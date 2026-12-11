"""Documentation checks for a GitHub pull_request checkout.

Uses only the checked-out tree, the PR event and read-only Git commands.
"""
from html import unescape
import json
import os
from pathlib import Path, PurePosixPath
import posixpath
import re
import subprocess
import sys
from urllib.parse import unquote, urlsplit

MAP = "docs/project-map/"
SECTIONS = (
    "README", "architecture", "classroom", "synchronization", "builder",
    "exercise-types", "calendar", "student", "finance", "access", "operations",
)
POLICY_DOCS = {"AGENTS.md", ".github/pull_request_template.md"}
DEPENDENCY_FILES = {
    "package.json", "package-lock.json", "pnpm-lock.yaml", "yarn.lock",
    "npm-shrinkwrap.json", "bun.lock", "bun.lockb",
}
COMMENTS = re.compile(r"<!--.*?(?:-->|$)", re.S)
FENCE = re.compile(r"^ {0,3}(\x60{3,}|~{3,})(.*)$")
HEADING = re.compile(r"^ {0,3}(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$")
DESTINATION = r'(?:<([^>\n]+)>|((?:\\.|[^\s()\\]|\([^()\n]*\))+))'
INLINE_LINK = re.compile(r"(?<!\\)\]\([ \t]*" + DESTINATION)
REFERENCE = re.compile(r"^ {0,3}\[[^\]\n]+\]:[ \t]*" + DESTINATION, re.M)
CODE_SPAN = re.compile(r"(\x60+)(?!\x60).*?(?<!\x60)\1(?!\x60)")


def git_paths(*args):
    data = subprocess.check_output(["git", *args])
    return {os.fsdecode(path) for path in data.split(b"\0") if path}


def visible_lines(markdown):
    fence = None
    for line in COMMENTS.sub("", markdown).splitlines():
        match = FENCE.match(line)
        if fence:
            if match and match[1][0] == fence[0] and len(match[1]) >= len(fence) and not match[2].strip():
                fence = None
            yield ""
        elif match:
            fence = match[1]
            yield ""
        else:
            yield line


def documentation(path):
    return PurePosixPath(path).suffix.lower() in {".md", ".mdx"}


def dependency_only(paths, author):
    if author != "dependabot[bot]":
        return False

    def allowed(path):
        item = PurePosixPath(path)
        workflow = item.parent == PurePosixPath(".github/workflows") and item.suffix in {".yml", ".yaml"}
        return item.name in DEPENDENCY_FILES or workflow

    return bool(paths) and all(allowed(path) for path in paths)


def impact_block(body):
    impact_level = None
    section = None
    fields = {"updated documentation": [], "no documentation changes": []}
    for line in visible_lines(body):
        match = HEADING.match(line)
        if match:
            level, title = len(match[1]), match[2].strip().lower()
            if impact_level is None:
                if title == "documentation impact":
                    impact_level = level
                continue
            if level <= impact_level:
                break
            section = title if title in fields else None
        elif impact_level is not None and section and re.search(r"\w", line):
            fields[section].append(line.strip())
    return impact_level is not None, fields


def impact_errors(body, changed, added_or_modified, author):
    if not changed or all(map(documentation, changed)) or dependency_only(changed, author):
        return []
    found, fields = impact_block(body)
    if not found:
        return ["Add a Documentation Impact section using the shared PR template."]
    if fields["no documentation changes"]:
        return []
    if not fields["updated documentation"]:
        return ["List the updated documents or give a reason why the documentation stays accurate."]
    if not any(map(documentation, added_or_modified)):
        return ["The PR lists documentation updates but has no added or modified Markdown. Update the relevant docs or explain why no update is needed."]
    return []


def resolve_relative(source, target):
    target = target.replace(r"\(", "(").replace(r"\)", ")")
    try:
        split = urlsplit(target)
    except ValueError:
        return None
    if split.scheme or split.netloc or split.path.startswith("/"):
        return None
    path = posixpath.normpath(posixpath.join(posixpath.dirname(source), unquote(split.path))) if split.path else source
    return path, unquote(split.fragment)


def markdown_anchors(markdown):
    prose = "\n".join(visible_lines(markdown))
    anchors = set(re.findall(r"""\b(?:id|name)\s*=\s*['"]([^'"]+)['"]""", prose))
    headings = re.compile(r"^ {0,3}(?:#{1,6}[ \t]+(.+?)\s*#*\s*$|([^\n]+)\n {0,3}(?:=+|-+)[ \t]*$)", re.M)
    slugs = set()
    for match in headings.finditer(prose):
        title = match[1] or match[2]
        title = unescape(re.sub(r"<[^>]*>|\]\([^)]*\)", "", title))
        slug = re.sub(r"[^\w -]", "", title.lower().strip()).replace(" ", "-")
        candidate = slug
        suffix = 1
        while candidate in slugs:
            candidate = f"{slug}-{suffix}"
            suffix += 1
        slugs.add(candidate)
    return anchors | slugs


def check_links(root, tracked, changed_docs):
    required = {f"{MAP}{section}.md" for section in SECTIONS}
    errors = [f"Missing project map file: {path}" for path in sorted(required - tracked)]
    sources = required | POLICY_DOCS | changed_docs | {
        path for path in tracked if path.startswith(MAP) and documentation(path)
    }
    dirs = {str(parent) for path in tracked for parent in PurePosixPath(path).parents}
    anchors = {}
    for path in sorted(sources & tracked):
        markdown = (root / path).read_text(encoding="utf-8-sig")
        prose = "\n".join(
            CODE_SPAN.sub("", line) for line in visible_lines(markdown)
            if not line.startswith(("\t", "    "))
        )
        for regex in (INLINE_LINK, REFERENCE):
            for match in regex.finditer(prose):
                target = match[1] or match[2]
                resolved = resolve_relative(path, target)
                if resolved is None:
                    continue
                destination, anchor = resolved
                if destination not in tracked and destination not in dirs:
                    errors.append(f"{path}: broken relative link to {target}")
                    continue
                if anchor and destination in tracked and documentation(destination):
                    if destination not in anchors:
                        anchors[destination] = markdown_anchors((root / destination).read_text(encoding="utf-8-sig"))
                    if anchor not in anchors[destination]:
                        errors.append(f"{path}: missing Markdown anchor in {target}")
    return errors


def main():
    event_path = os.environ.get("GITHUB_EVENT_PATH")
    if not event_path:
        sys.exit("Set GITHUB_EVENT_PATH to a pull_request event JSON.")
    pr = json.loads(Path(event_path).read_text(encoding="utf-8"))["pull_request"]
    base = pr["base"]["sha"]
    head = pr["head"]["sha"]
    changes = f"{base}...{head}"
    changed = git_paths("diff", "--no-renames", "--name-only", "-z", changes)
    added_or_modified = git_paths(
        "diff", "--no-renames", "--diff-filter=AM", "--name-only", "-z", changes
    )
    tracked = git_paths("ls-files", "-z")
    errors = check_links(Path.cwd(), tracked, {p for p in added_or_modified if documentation(p)})
    errors += impact_errors(pr.get("body") or "", changed, added_or_modified, pr["user"]["login"])
    for error in errors:
        print(error)
    if errors:
        return 1
    print("Documentation checks passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
