import subprocess
import sys
from pathlib import Path

from fontTools.ttLib import TTFont

repository = Path(__file__).resolve().parents[3]
source_folder = repository / "docs/design/redesign/fonts"
output_folder = repository / "apps/web/public/fonts"

weights = {
    "Medium": 500,
    "SemiBold": 600,
    "Bold": 700,
    "ExtraBold": 800,
}

latin_and_marks = ",".join(
    [
        "U+0000-00FF",
        "U+0131",
        "U+0152-0153",
        "U+02BB-02BC",
        "U+02C6",
        "U+02DA",
        "U+02DC",
        "U+0304",
        "U+0308",
        "U+0329",
        "U+2000-206F",
        "U+20AC",
        "U+2122",
        "U+2191-2193",
        "U+2212",
        "U+2215",
        "U+FEFF",
        "U+FFFD",
    ]
)

source_family = "Saira SemiCondensed"
source_postscript_family = "SairaSemiCondensed"
family = "Nearby Sans Semi Condensed"
postscript_family = "NearbySansSemiCondensed"
text_box_ascent = 893
text_box_descent = 197
display_name_ids = (1, 4, 16)
postscript_name_ids = (3, 6)


def output_path(weight: int) -> Path:
    return output_folder / f"nearby-sans-semi-condensed-{weight}.woff2"


def subset(source: Path, output: Path) -> None:
    subprocess.run(
        [
            sys.executable,
            "-m",
            "fontTools.subset",
            str(source),
            f"--output-file={output}",
            "--flavor=woff2",
            "--no-hinting",
            "--desubroutinize",
            f"--unicodes={latin_and_marks}",
            "--name-IDs=0,1,2,3,4,5,6,13,14,16,17",
        ],
        check=True,
    )


def rename(output: Path) -> None:
    font = TTFont(output, recalcTimestamp=False)

    for record in font["name"].names:
        if record.nameID in display_name_ids:
            record.string = record.toUnicode().replace(source_family, family)
        elif record.nameID in postscript_name_ids:
            record.string = record.toUnicode().replace(source_postscript_family, postscript_family)

    cff = font["CFF "].cff
    cff.fontNames = [name.replace(source_postscript_family, postscript_family) for name in cff.fontNames]
    top = cff.topDictIndex[0]
    top.FullName = top.FullName.replace(source_family, family)
    top.FamilyName = top.FamilyName.replace(source_family, family)

    tighten_text_box(font)

    font.flavor = "woff2"
    font.save(output)


def tighten_text_box(font: TTFont) -> None:
    hhea = font["hhea"]
    hhea.ascent = text_box_ascent
    hhea.descent = -text_box_descent
    hhea.lineGap = 0

    os2 = font["OS/2"]
    os2.sTypoAscender = text_box_ascent
    os2.sTypoDescender = -text_box_descent
    os2.sTypoLineGap = 0


def main() -> None:
    output_folder.mkdir(parents=True, exist_ok=True)

    for style, weight in weights.items():
        source = source_folder / f"SairaSemiCondensed-{style}.otf"
        output = output_path(weight)
        subset(source, output)
        rename(output)
        print(f"{output.relative_to(repository)}: {output.stat().st_size} bytes")


if __name__ == "__main__":
    main()
