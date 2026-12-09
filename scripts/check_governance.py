import re
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ADR_DIR = ROOT / "docs/adr"
REQUIRED = (
    "AGENTS.md",
    "docs/PRD.md",
    "docs/HLD.md",
    "docs/adr/README.md",
    "docs/adr/TEMPLATE.md",
    "docs/engineering/QUALITY-GATES.md",
    "docs/engineering/DELIVERY-PLAN.md",
)
SECTIONS = ("Context", "Decision", "Alternatives considered", "Consequences", "Verification")
STATUSES = {"Proposed", "Accepted", "Superseded"}
ADR_ID = r"ADR-[0-9]{4}"
INDEX_ROW = re.compile(rf"\|\s*\[({ADR_ID})\]\(([^)]+)\)\s*\|\s*([^|]+)\|\s*([^|]+)\|")


def read(path, errors):
    label = path.relative_to(ROOT)
    try:
        content = path.read_text(encoding="utf-8")
    except (OSError, UnicodeError) as error:
        errors.append(f"{label}: {error}")
        return ""
    if not content.strip():
        errors.append(f"{label}: file is empty")
    return content


def parse_record(path, errors):
    content = read(path, errors)
    heading = re.fullmatch(rf"# ({ADR_ID}):\s*\S.*", content.partition("\n")[0])
    if not heading or not re.fullmatch(rf"{heading[1][4:]}-[a-z0-9-]+\.md", path.name):
        errors.append(f"{path.name}: expected an ADR heading and matching numbered filename")
        return None
    metadata, *sections = re.split(r"^## ([^\n]+)\n", content, flags=re.MULTILINE)
    bodies = dict(zip(sections[::2], sections[1::2]))
    for section in SECTIONS:
        if sections[::2].count(section) != 1 or not bodies.get(section, "").strip():
            errors.append(f"{path.name}: expected one non-empty {section} section")
    fields = {}
    for key in ("Status", "Date", "Supersedes", "Superseded by"):
        values = re.findall(rf"^{key}:[ \t]*(.*)$", metadata, flags=re.MULTILINE)
        if len(values) != 1:
            errors.append(f"{path.name}: expected one {key} field")
        fields[key] = values[0].strip() if len(values) == 1 else ""
    if fields["Status"] not in STATUSES:
        errors.append(f"{path.name}: invalid Status")
    try:
        date.fromisoformat(fields["Date"])
        if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", fields["Date"]):
            raise ValueError
    except ValueError:
        errors.append(f"{path.name}: invalid Date, expected YYYY-MM-DD")
    for key in ("Supersedes", "Superseded by"):
        if fields[key] != "None" and not re.fullmatch(ADR_ID, fields[key]):
            errors.append(f"{path.name}: invalid {key}, expected an ADR ID or None")
    return heading[1], fields


def read_records(errors):
    records = {}
    for path in sorted(ADR_DIR.glob("*.md")):
        if path.name in {"README.md", "TEMPLATE.md"}:
            continue
        parsed = parse_record(path, errors)
        if parsed is None:
            continue
        identifier, fields = parsed
        if identifier in records:
            errors.append(f"{path.name}: duplicate {identifier}")
        else:
            records[identifier] = (path.name, fields)
    if not records:
        errors.append("docs/adr: no ADRs found")
    return records


def check_index(content, records, errors):
    indexed = set()
    for line in content.splitlines():
        if not line.lstrip().startswith("| ["):
            continue
        row = INDEX_ROW.fullmatch(line.strip())
        if not row:
            errors.append(f"ADR index: malformed row {line.strip()}")
            continue
        identifier, filename, _, status = row.groups()
        if identifier in indexed:
            errors.append(f"ADR index: duplicate {identifier}")
        indexed.add(identifier)
        if identifier not in records:
            errors.append(f"ADR index: unknown {identifier}")
            continue
        expected_filename, fields = records[identifier]
        if filename != expected_filename:
            errors.append(f"ADR index: {identifier} links to {filename}, expected {expected_filename}")
        if status.strip() != fields["Status"]:
            errors.append(f"ADR index: {identifier} status mismatch")
    for identifier in sorted(records.keys() - indexed):
        errors.append(f"ADR index: missing {identifier}")


def check_successors(records, errors):
    for identifier, (_, fields) in records.items():
        predecessor = fields["Supersedes"]
        successor = fields["Superseded by"]
        status = fields["Status"]
        if predecessor != "None":
            if predecessor not in records or predecessor >= identifier:
                errors.append(f"{identifier}: Supersedes must name an earlier ADR")
            elif status in {"Accepted", "Superseded"}:
                prior = records[predecessor][1]
                if prior["Status"] != "Superseded" or prior["Superseded by"] != identifier:
                    errors.append(f"{identifier}: predecessor does not point back as superseded")
        if status != "Superseded":
            if successor != "None":
                errors.append(f"{identifier}: only a Superseded ADR may name a successor")
            continue
        if successor not in records or successor <= identifier:
            errors.append(f"{identifier}: Superseded by must name a later ADR")
            continue
        following = records[successor][1]
        if following["Status"] not in {"Accepted", "Superseded"}:
            errors.append(f"{identifier}: successor must be accepted or subsequently superseded")
        if following["Supersedes"] != identifier:
            errors.append(f"{identifier}: successor does not point back")


def main():
    errors = []
    docs = {name: read(ROOT / name, errors) for name in REQUIRED}
    records = read_records(errors)
    check_index(docs["docs/adr/README.md"], records, errors)
    check_successors(records, errors)
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    print(f"Governance check passed ({len(REQUIRED)} required documents, {len(records)} ADRs).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
