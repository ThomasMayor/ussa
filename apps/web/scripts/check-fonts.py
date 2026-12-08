import re
import sys
from pathlib import Path

from fontTools.ttLib import TTFont

repository = Path(__file__).resolve().parents[3]
source_folder = repository / "docs/design/redesign/fonts"
output_folder = repository / "apps/web/public/fonts"
stylesheet = repository / "apps/web/src/styles/base.css"
page = repository / "apps/web/index.html"
family = "Nearby Sans Semi Condensed"
postscript_family = "NearbySansSemiCondensed"

weights = {
    "Medium": 500,
    "SemiBold": 600,
    "Bold": 700,
    "ExtraBold": 800,
}

renamed_name_ids = (1, 3, 4, 6, 16)
kept_name_ids = (0, 13, 14)
required_characters = {
    0x00A0: "no-break space",
    0x2032: "prime",
    0x2192: "rightwards arrow",
}
forbidden_name = "saira"
text_box = (893, 197)


def names_of(font: TTFont) -> dict[int, str]:
    return {record.nameID: record.toUnicode() for record in font["name"].names if record.platformID == 3}


def feature_tags(font: TTFont) -> set[str]:
    tags: set[str] = set()

    for table_tag in ("GSUB", "GPOS"):
        if table_tag in font and font[table_tag].table.FeatureList is not None:
            tags.update(record.FeatureTag for record in font[table_tag].table.FeatureList.FeatureRecord)

    return tags


def problems_of(style: str, weight: int) -> list[str]:
    output = output_folder / f"nearby-sans-semi-condensed-{weight}.woff2"
    if not output.exists():
        return [f"{output.name} is missing"]

    source = TTFont(source_folder / f"SairaSemiCondensed-{style}.otf")
    font = TTFont(output)
    problems: list[str] = []

    if font.flavor != "woff2":
        problems.append(f"{output.name} is not woff2")

    names = names_of(font)
    source_names = names_of(source)
    for name_id in renamed_name_ids:
        if name_id not in source_names:
            continue

        name = names.get(name_id)
        expected_prefix = postscript_family if name_id in (3, 6) else family
        if name is None:
            problems.append(f"{output.name}: name ID {name_id} is missing")
        elif forbidden_name in name.lower() or expected_prefix not in name:
            problems.append(f"{output.name}: name ID {name_id} says {name!r}, not {expected_prefix!r}")

    for name_id in kept_name_ids:
        if names.get(name_id) != source_names.get(name_id):
            problems.append(f"{output.name}: name ID {name_id} differs from the source")

    top = font["CFF "].cff.topDictIndex[0]
    source_top = source["CFF "].cff.topDictIndex[0]
    for field in ("FullName", "FamilyName"):
        if forbidden_name in getattr(top, field).lower() or not getattr(top, field).startswith(family):
            problems.append(f"{output.name}: CFF {field} says {getattr(top, field)!r}")

    if not all(name.startswith(f"{postscript_family}-") for name in font["CFF "].cff.fontNames):
        problems.append(f"{output.name}: CFF FontName says {font['CFF '].cff.fontNames!r}")

    for field in ("Notice", "Copyright"):
        if getattr(top, field) != getattr(source_top, field):
            problems.append(f"{output.name}: CFF {field} differs from the source")

    if "tnum" in feature_tags(font):
        problems.append(f"{output.name} keeps the tnum feature")

    characters = font.getBestCmap()
    for code, description in required_characters.items():
        if code not in characters:
            problems.append(f"{output.name} has no {description} (U+{code:04X})")

    metrics = {
        "hhea": (font["hhea"].ascent, -font["hhea"].descent),
        "OS/2 typo": (font["OS/2"].sTypoAscender, -font["OS/2"].sTypoDescender),
    }
    for table, ascent_and_descent in metrics.items():
        if ascent_and_descent != text_box:
            problems.append(f"{output.name}: {table} ascent and descent are {ascent_and_descent}, not {text_box}")

    source_centre = source["hhea"].ascent + source["hhea"].descent
    if text_box[0] - text_box[1] != source_centre:
        problems.append(f"{output.name}: the text box moves the baseline ({text_box} against {source_centre})")

    if font["OS/2"].usWeightClass != weight:
        problems.append(f"{output.name} has weight {font['OS/2'].usWeightClass}, not {weight}")

    return problems


def stylesheet_problems() -> list[str]:
    faces = re.findall(r"@font-face\s*\{([^}]*)\}", stylesheet.read_text())
    declared = {}
    problems: list[str] = []

    for face in faces:
        family_match = re.search(r"font-family:\s*['\"]([^'\"]+)['\"]", face)
        weight_match = re.search(r"font-weight:\s*(\d+)", face)
        source_match = re.search(r"url\(['\"]?/fonts/([^'\")]+)['\"]?\)", face)
        if family_match is None or weight_match is None or source_match is None:
            problems.append(f"an @font-face in {stylesheet.name} lacks its family, weight or source")
            continue

        if forbidden_name in family_match.group(1).lower() or family_match.group(1) != family:
            problems.append(f"@font-face family {family_match.group(1)!r} is not {family!r}")

        if re.search(r"font-display:\s*swap\s*;", face) is None:
            problems.append(f"the @font-face of weight {weight_match.group(1)} has no font-display: swap")

        declared[int(weight_match.group(1))] = source_match.group(1)

    for weight in weights.values():
        if declared.get(weight) != f"nearby-sans-semi-condensed-{weight}.woff2":
            problems.append(f"{stylesheet.name} declares no @font-face for weight {weight}")

    return problems


def preload_problems() -> list[str]:
    preloads = re.findall(r"<link[^>]*rel=\"preload\"[^>]*>", page.read_text())
    problems: list[str] = []

    for weight in weights.values():
        wanted = f'href="/fonts/nearby-sans-semi-condensed-{weight}.woff2"'
        matching = [link for link in preloads if wanted in link]
        if len(matching) != 1 or 'as="font"' not in matching[0] or "crossorigin" not in matching[0]:
            problems.append(f"{page.name} does not preload weight {weight} once, as a font, with crossorigin")

    return problems


def main() -> None:
    problems = [problem for style, weight in weights.items() for problem in problems_of(style, weight)]
    problems.extend(stylesheet_problems())
    problems.extend(preload_problems())

    if not (output_folder / "OFL.txt").exists():
        problems.append("OFL.txt is missing beside the fonts")

    if problems:
        print("\n".join(problems))
        sys.exit(1)

    print(f"Fonts checked: {len(weights)} weights in {output_folder.relative_to(repository)}")


if __name__ == "__main__":
    main()
