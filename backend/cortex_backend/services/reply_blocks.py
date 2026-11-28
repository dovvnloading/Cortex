"""Reading the parts of a model reply that are not the answer.

A reply can carry a ``<memory_command>`` proposal, a ``<code_execution_request>``
block and an inline ``<think>`` trace next to the text the user should read.
:meth:`SynthesisAgent._parse_and_clean_response` uses these helpers to lift
them out. They are pure text functions -- no model, no I/O, no logging -- so the
edge cases can be tested without a runtime.

Three rules keep a small local model's mistakes from reaching the user or being
mistaken for a request:

* **An unterminated block is still a block.** A reply that hits the context
  ceiling mid-envelope must not leave half of a JSON object in the answer. The
  block runs to the end of the text and is reported as unterminated.
* **A quoted tag is prose.** ``<memory_command>`` written inside an inline
  code span or a fenced block is the model explaining the format, not using
  it. Treating it as a live command turns every "how do you save memories?"
  answer into a proposal.
* **Linear time.** Model output is not trusted to be well formed, including
  megabytes of whitespace after an opening tag, so nothing here backtracks over
  the text more than once.
"""

from __future__ import annotations

import re
from bisect import bisect_right
from dataclasses import dataclass
from heapq import merge


@dataclass(frozen=True, slots=True)
class TagBlock:
    """One ``<tag>...</tag>`` block found in a reply."""

    # Text between the tags, stripped of surrounding whitespace.
    payload: str
    # False when the text ended before the closing tag arrived.
    closed: bool


# A fence opens with at least three backticks or tildes, indented by at most
# three spaces, and closes with the same character at least as many times.
_FENCE_RE = re.compile(r" {0,3}(`{3,}|~{3,})")
_BACKTICK_RUN_RE = re.compile(r"`+")
# A line that starts a block of its own, so a code span cannot continue into it
# from the line before: a list item, a heading or a thematic break.
_BLOCK_START_RE = re.compile(r" {0,3}(?:[-+*][ \t]|\d{1,9}[.)][ \t]|#{1,6}(?:[ \t]|$)|(?:[-*_][ \t]*){3,}$)")
_BLOCKQUOTE_RE = re.compile(r" {0,3}>")

_THINK_OPEN_RE = re.compile(r"\s*<think>", re.IGNORECASE)
_THINK_CLOSE_RE = re.compile(r"</think>", re.IGNORECASE)


def _inline_code_spans(paragraph: str, base: int) -> list[tuple[int, int]]:
    """Spans of ``` `code` ``` in one paragraph, as offsets into the whole text.

    A span opens at a run of backticks and closes at the next run of exactly
    the same length, so a stray single backtick pairs with nothing. As in
    CommonMark, a span may continue over line breaks inside its paragraph,
    so an example the model wrapped across two lines is quoted as the user
    sees it. Spans never cross a paragraph or block boundary: that keeps one
    unmatched backtick early in an answer from swallowing a real block
    further down. Linear in the number of backtick runs.
    """
    runs = [(match.start(), match.end()) for match in _BACKTICK_RUN_RE.finditer(paragraph)]
    # next_same[i]: the next run after i with the same length, found right to left.
    next_same: list[int | None] = [None] * len(runs)
    last_seen: dict[int, int] = {}
    for index in range(len(runs) - 1, -1, -1):
        length = runs[index][1] - runs[index][0]
        next_same[index] = last_seen.get(length)
        last_seen[length] = index
    spans: list[tuple[int, int]] = []
    index = 0
    while index < len(runs):
        later = next_same[index]
        if later is None:
            index += 1
            continue
        spans.append((base + runs[index][0], base + runs[later][1]))
        index = later + 1
    return spans


def _starts_new_block(line: str, previous: str) -> bool:
    """Whether ``line`` cannot continue the paragraph ``previous`` belongs to."""
    if _BLOCK_START_RE.match(line):
        return True
    return bool(_BLOCKQUOTE_RE.match(line)) != bool(_BLOCKQUOTE_RE.match(previous))


def _indent_columns(line: str) -> int:
    """Count Markdown indentation, with tabs advancing to a 4-column stop."""
    column = 0
    for char in line:
        if char == " ":
            column += 1
        elif char == "\t":
            column += 4 - column % 4
        else:
            break
    return column


def _indented_code_spans(text: str) -> list[tuple[int, int]]:
    """CommonMark-style four-column code blocks, including blank lines.

    An indented block starts at the document beginning or after a blank line,
    not in the middle of a running paragraph. Once opened, further indented
    lines and intervening blank lines belong to that block until a nonblank
    dedented line ends it. Indentation beyond four columns remains quoted.
    """
    spans: list[tuple[int, int]] = []
    offset = 0
    start: int | None = None
    end = 0
    previous_blank = True
    for line in text.splitlines(keepends=True):
        line_start = offset
        offset += len(line)
        blank = not line.strip()
        indented = _indent_columns(line) >= 4

        if start is not None:
            if blank or indented:
                end = offset
                previous_blank = blank
                continue
            spans.append((start, end))
            start = None

        if indented and previous_blank and not blank:
            start = line_start
            end = offset
        previous_blank = blank

    if start is not None:
        spans.append((start, end))
    return spans


def quoted_spans(text: str) -> list[tuple[int, int]]:
    """Half-open ``(start, end)`` ranges of ``text`` that are quoted code.

    Fenced blocks (a fence left open runs to the end, as in Markdown),
    inline code spans (within one paragraph) and four-column indented code
    blocks. The result is sorted and never overlaps.
    """
    spans: list[tuple[int, int]] = []
    offset = 0
    fence_char = ""
    fence_length = 0
    fence_start = 0
    # The paragraph being collected: its start offset and its last line.
    paragraph_start: int | None = None
    paragraph_last = ""

    def end_paragraph(end: int) -> None:
        nonlocal paragraph_start
        if paragraph_start is not None:
            spans.extend(_inline_code_spans(text[paragraph_start:end], paragraph_start))
            paragraph_start = None

    for line in text.splitlines(keepends=True):
        line_start = offset
        offset += len(line)
        marker = _FENCE_RE.match(line)
        if fence_char:
            if (
                marker is not None
                and marker.group(1)[0] == fence_char
                and len(marker.group(1)) >= fence_length
                and not line[marker.end():].strip()
            ):
                spans.append((fence_start, offset))
                fence_char = ""
            continue
        # A backtick fence cannot carry a backtick in its info string; a line
        # like ```code``` is an inline span, not a fence.
        if marker is not None and not (
            marker.group(1)[0] == "`" and "`" in line[marker.end():]
        ):
            end_paragraph(line_start)
            fence_char = marker.group(1)[0]
            fence_length = len(marker.group(1))
            fence_start = line_start
            continue
        if not line.strip():
            end_paragraph(line_start)
            continue
        if paragraph_start is not None and _starts_new_block(line, paragraph_last):
            end_paragraph(line_start)
        if paragraph_start is None:
            paragraph_start = line_start
        paragraph_last = line
    end_paragraph(offset)
    if fence_char:
        spans.append((fence_start, offset))
    # Both scanners emit spans in input order. Merge their ordered streams
    # instead of sorting (or filtering once per tag): even enormous malformed
    # model replies remain bounded to linear work.
    combined: list[tuple[int, int]] = []
    for start, end in merge(spans, _indented_code_spans(text)):
        if combined and start <= combined[-1][1]:
            combined[-1] = (combined[-1][0], max(combined[-1][1], end))
        else:
            combined.append((start, end))
    return combined


# Envelopes whose payload is one JSON value. Their closing tag can legitimately
# appear inside a JSON string ("the literal </memory_command> delimiter"), so it
# ends the block only outside one.
JSON_ENVELOPE_TAGS = frozenset({"memory_command", "code_execution_request"})


class JsonCloserScanner:
    """Find a closing tag outside any JSON string, across as many reads as needed.

    The state (position, inside a string, after a backslash) carries over, so a
    caller that receives the payload in chunks scans each character once. The
    closing tag itself holds no quote or backslash, so it never changes the
    string state it is being matched against.
    """

    def __init__(self, closing: str) -> None:
        self._closing = re.compile(re.escape(closing), re.IGNORECASE)
        self._size = len(closing)
        self._position = 0
        self._in_string = False
        self._escaped = False

    def find(self, text: str) -> int:
        """Index in ``text`` where the closing tag starts, or -1 if not (yet) found.

        ``text`` must be the payload read so far, from its first character,
        growing between calls.
        """
        closing = self._closing
        size = self._size
        index = self._position
        while index < len(text):
            char = text[index]
            if self._in_string:
                if self._escaped:
                    self._escaped = False
                elif char == "\\":
                    self._escaped = True
                elif char == '"':
                    self._in_string = False
            elif char == '"':
                self._in_string = True
            elif char == "<":
                if len(text) - index < size:
                    break  # the rest of a possible closer has not arrived
                if closing.match(text, index) is not None:
                    self._position = index
                    return index
            index += 1
        self._position = index
        return -1


def json_envelope_end(text: str, start: int, closing: str) -> int:
    """Where the closing tag of a JSON envelope whose payload starts at ``start`` begins.

    The first closer outside a JSON string. When there is none -- the payload
    is not valid JSON, say an unbalanced quote -- the first literal closer, as
    before, so a malformed command can never swallow the rest of the answer.
    -1 when the closing tag never appears.
    """
    found = JsonCloserScanner(closing).find(text[start:])
    if found != -1:
        return start + found
    # Search the original text: Unicode case conversion can change offsets.
    literal = re.compile(re.escape(closing), re.IGNORECASE).search(text, start)
    return -1 if literal is None else literal.start()


def extract_tag_blocks(text: str, tag: str) -> tuple[list[TagBlock], str]:
    """Find every live ``<tag>`` block and return them with ``text`` minus them.

    Matching is case-insensitive because models get tag case wrong often
    enough that a strict match would leave the block in the answer. An opening
    tag inside quoted code is not an opening (see the module notes). An opening
    with no closing tag after it runs to the end of the text and comes back as
    a block with ``closed=False``.
    """
    opening = re.compile(f"<{re.escape(tag)}>", re.IGNORECASE)
    closing = re.compile(f"</{re.escape(tag)}>", re.IGNORECASE)
    blocks: list[TagBlock] = []
    kept: list[str] = []
    position = 0
    copied = 0
    spans: list[tuple[int, int]] | None = None
    starts: list[int] = []
    while True:
        found = opening.search(text, position)
        if found is None:
            break
        if spans is None:
            # Only pay for the scan when a tag is actually present.
            spans = quoted_spans(text)
            starts = [start for start, _ in spans]
        slot = bisect_right(starts, found.start()) - 1
        if slot >= 0 and found.start() < spans[slot][1]:
            position = found.end()
            continue
        kept.append(text[copied:found.start()])
        if tag.lower() in JSON_ENVELOPE_TAGS:
            # A closer inside a JSON string is part of the payload (#612).
            close_at = json_envelope_end(text, found.end(), f"</{tag}>")
            close_end = close_at + len(tag) + 3
        else:
            end = closing.search(text, found.end())
            close_at, close_end = (-1, -1) if end is None else (end.start(), end.end())
        if close_at == -1:
            blocks.append(TagBlock(text[found.end():].strip(), closed=False))
            copied = len(text)
            break
        blocks.append(TagBlock(text[found.end():close_at].strip(), closed=True))
        copied = position = close_end
    kept.append(text[copied:])
    return blocks, "".join(kept)


def split_leading_reasoning(text: str) -> tuple[str | None, str]:
    """Lift a ``<think>`` block that opens the reply into ``(reasoning, rest)``.

    Some templates put reasoning inline instead of in a separate field: any
    DeepSeek-R1 distill or third-party Qwen3 quant whose chat template the
    runtime does not recognise. Only a block at the very start counts, since a
    ``<think>`` in the middle of an answer is far more likely to be the model
    discussing the tag. A block that never closes is all reasoning and leaves
    an empty answer. An empty block, which some templates emit when thinking
    is off, yields no reasoning at all.
    """
    opened = _THINK_OPEN_RE.match(text)
    if opened is None:
        return None, text
    closed = _THINK_CLOSE_RE.search(text, opened.end())
    if closed is None:
        return text[opened.end():].strip() or None, ""
    return text[opened.end():closed.start()].strip() or None, text[closed.end():]
