#!/usr/bin/env python3
"""Makes the three Last Standing player sheets fillable.

    python3 scripts/sheets/make-fillable.py <folder with the PNG files> <output folder>

The pictures belong to the book and are never part of this repository. Only the
positions of the fields are here, measured on a page of 1530 x 1980 points.
Needs nothing but Python and macOS' sips.
"""
import re, struct, subprocess, sys, tempfile, zlib
from pathlib import Path

W, H, SCALE = 1530, 1980, 0.4  # to a US Letter page of 612 x 792 pt
fields = []

def field(name, tip, x0, y0, x1, y1, size=9, center=False, multi=False, limit=None):
    fields.append(dict(name=name, tip=tip, box=(x0, y0, x1, y1), size=size, center=center, multi=multi, limit=limit))

def circle(name, tip, x, y, r, size=14):
    d = r * 0.72
    field(name, tip, x - d, y - d * 0.8, x + d, y + d * 0.8, size, center=True, limit=6)

def rows(name, tip, x0, x1, ys, height=30):
    for i, y in enumerate(ys, 1):
        field(f"{name}_{i:02}", f"{tip}, line {i}", x0, y - height, x1, y - 1, 9)

def gun(name, tip, x, y, dx=0):
    """Two rows of grey boxes. x, y: top left corner of the first."""
    field(f"{name}_name", f"{tip}: name", x + 50, y + 4, x + 353, y + 47, 10)
    field(f"{name}_damage", f"{tip}: damage", x + 438, y + 4, x + 604, y + 47, 10)
    y += 66
    field(f"{name}_firerate", f"{tip}: fire rate", x + 77, y + 4, x + 207, y + 47, 10)
    field(f"{name}_capacity", f"{tip}: capacity", x + 303, y + 4, x + 353, y + 47, 10, center=True)
    field(f"{name}_reload", f"{tip}: reload", x + 430, y + 4, x + 486, y + 47, 10, center=True)
    field(f"{name}_ap", f"{tip}: armor piercing", x + 521, y + 4, x + 604, y + 47, 10)

def melee(name, tip, x, y, label):
    field(f"{name}_name", f"{tip}: name", x + label, y + 3, x + 353, y + 42, 10)
    field(f"{name}_durability", f"{tip}: durability", x + 465, y + 3, x + 604, y + 42, 10)
    y += 60
    field(f"{name}_damage", f"{tip}: damage", x + 69, y + 3, x + 252, y + 42, 10)
    field(f"{name}_damage_type", f"{tip}: damage type", x + 348, y + 3, x + 473, y + 42, 10)
    field(f"{name}_ap", f"{tip}: armor piercing", x + 514, y + 3, x + 604, y + 42, 10)

def character_sheet():
    for skill, y in zip("Brutality Aiming Elusive Instinct Scavenging Survival Maintenance Medicine".split(), (191, 321, 451, 581, 708, 838, 967, 1098)):
        circle(f"skill_{skill.lower()}_modifier", f"{skill}: modifier", 263, y, 48)
        circle(f"skill_{skill.lower()}_dice", f"{skill}: dice", 401, y, 48, 11)
    gun("long_gun", "Long gun", 533, 92)
    gun("short_gun", "Short gun", 533, 263)
    gun("long_gun_holster", "Long gun holster", 533, 429)
    gun("short_gun_holster", "Short gun holster", 533, 584)
    melee("melee", "Melee weapon", 533, 726, 147)
    for name, tip, x in (("smoke_bomb", "Smoke bombs, at most 3", 545), ("trap_mine", "Trap mines, at most 3", 629), ("nail_bomb", "Nail bombs, at most 3", 710),
                         ("pipe_bomb", "Pipe bombs, at most 3", 953), ("molotov", "Molotovs, at most 3", 1036), ("bottle_brick", "Bottle or brick, at most 1", 1117)):
        field(name, tip, x - 25, 903, x + 7, 943, 11, center=True, limit=2)
    field("max_health", "Max health", 1206, 425, 1330, 538, 24, center=True, limit=4)
    field("health", "Health", 1359, 425, 1481, 560, 24, center=True, limit=4)
    field("parts", "Parts", 1206, 645, 1330, 737, 20, center=True, limit=5)
    field("pills", "Pills", 1359, 648, 1481, 736, 20, center=True, limit=5)
    field("tool_level", "Tool level", 1208, 818, 1336, 914, 20, center=True, limit=4)
    field("medicine", "Medicine", 1378, 828, 1464, 894, 18, center=True, limit=4)
    field("first_aid_quantity", "First aid: quantity", 617, 1066, 702, 1100, 10)
    field("first_aid_amount", "First aid: amount healed", 603, 1131, 702, 1165, 10)
    for name, tip, y in (("binding", "Binding", 1089), ("rags", "Rags", 1195), ("alcohol", "Alcohol", 1299), ("blades", "Blades", 1405), ("sugar", "Sugar", 1511), ("explosives", "Explosives", 1615)):
        circle(f"crafting_{name}", f"Crafting: {tip}", 1300, y, 46)
    ys = (1258, 1293, 1330, 1366, 1400, 1434, 1467, 1501, 1534, 1568, 1602)
    rows("backpack_left", "Backpack, left column", 113, 373, ys, 31)
    rows("backpack_right", "Backpack, right column", 417, 678, ys, 31)
    rows("upgrades", "Upgrades", 768, 1171, (1029, 1064, 1102, 1137, 1171, 1205, 1239, 1272, 1306, 1340, 1374, 1408, 1442, 1475, 1509, 1543, 1577, 1610), 31)
    for (name, tip), x in zip((("9mm", "9mm"), ("357", ".357"), ("44", ".44"), ("308", ".308"), ("556", "5.56"), ("762", "7.62"), ("45_70", ".45-70"), ("shell", "Shell"), ("arrow", "Arrow"), ("fuel", "Fuel"), ("shiv", "Shiv")),
                              (241, 357, 474, 591, 707, 823, 940, 1057, 1174, 1290, 1406)):
        circle(f"ammo_{name}", f"Ammo: {tip}", x, 1870, 50)

def journal():
    field("name_1", "Name", 182, 112, 561, 150, 12)
    rows("name_more", "Name", 78, 560, (186, 215, 244), 26)
    field("age_1", "Age", 150, 280, 561, 318, 12)
    rows("age_more", "Age", 78, 560, (348, 377, 406), 26)
    field("region_1", "Region", 214, 437, 561, 475, 12)
    rows("region_more", "Region", 78, 560, (505,), 26)
    for name, tip, x0, x1, y in (("gender", "Gender", 690, 925, 101), ("hair", "Hair", 945, 1210, 101), ("eye_color", "Eye color", 1230, 1465, 101),
                                 ("height", "Height", 680, 925, 192), ("build", "Physical build", 945, 1210, 192), ("skin", "Skin", 1230, 1470, 192)):
        field(name, tip, x0, y - 34, x1, y - 1, 10, center=True)
    for name, x0, n in (("motivation", 677, 11), ("traits", 947, 10), ("backstory", 1218, 11)):
        field(name, name.capitalize(), x0, 455, x0 + 232, 904 if n == 11 else 866, 9, multi=True)
    ys = (660, 699, 738, 776, 814, 852, 890, 929)
    rows("travel_log_left", "Travel log, left column", 114, 303, ys, 30)
    rows("travel_log_right", "Travel log, right column", 336, 525, ys, 30)
    for name, tip, x, y, end in (("relationships", "Relationships", 288, 1057, 1197), ("objectives", "Objectives", 236, 1250, 1391), ("notes", "Notes", 172, 1463, 1882)):
        field(f"{name}_first", f"{tip}, first line", x, y - 32, 802, y - 1, 10)
        field(name, tip, 90, y + 5, 803, end, 10, multi=True)
    for name, tip, x, y, end in (("factions_neutral", "Neutral factions", 1115, 1061, 1171), ("factions_enemy", "Enemy factions", 1089, 1251, 1361), ("factions_ally", "Ally factions", 1061, 1438, 1540)):
        field(f"{name}_first", f"{tip}, first line", x, y - 32, 1467, y - 1, 10)
        field(name, tip, 873, y + 5, 1467, end, 10, multi=True)
    rows("kills", "Kills", 878, 1168, (1669, 1703, 1738, 1775, 1810, 1847, 1881), 30)

def additional_weapons():
    for i, y in enumerate((168, 340, 506, 661), 1): gun(f"extra_long_gun_{i}", f"Extra long gun {i}", 109, y)
    for i, y in enumerate((915, 1087, 1253, 1408), 1): gun(f"extra_short_gun_{i}", f"Extra short gun {i}", 107, y)
    for i, y in enumerate((313, 491, 651, 822), 1): melee(f"extra_melee_{i}", f"Extra melee weapon {i}", 830, y, 58)
    left = (1232, 1279, 1321, 1367, 1405, 1451, 1493, 1541, 1584, 1631, 1672, 1720, 1762, 1802)
    for i, y in enumerate(left, 1):
        field(f"workbench_{i:02}_weapon", f"Workbench {i}: weapon", 802, y - 34, 957, y - 2, 9)
        field(f"workbench_{i:02}_upgrade", f"Workbench {i}: upgrade", 997, y - 32, 1387, y, 9)

PAGES = [("Character Sheet", character_sheet), ("Survivors Journal", journal), ("Additional Weapons", additional_weapons)]

def grey(png: Path):
    """The picture as losslessly packed grey values."""
    with tempfile.TemporaryDirectory() as tmp:
        bmp = Path(tmp) / "page.bmp"
        subprocess.run(["sips", "-s", "format", "bmp", str(png), "--out", str(bmp)], check=True, capture_output=True)
        data = bmp.read_bytes()
    start, = struct.unpack_from("<I", data, 10)
    w, h = struct.unpack_from("<ii", data, 18)
    bits, = struct.unpack_from("<H", data, 28)
    step, stride, up = bits // 8, (w * bits + 31) // 32 * 4, h > 0
    h = abs(h)
    out = bytearray()
    for y in range(h):
        at = start + (h - 1 - y if up else y) * stride
        line = data[at + 1:at + w * step:step]  # green stands for all three
        if step == 4:  # clear pixels are paper
            alpha = data[at + 3:at + w * step:4]
            if min(alpha) < 255: line = bytes((g * a + 255 * (255 - a)) // 255 for g, a in zip(line, alpha))
        out += line
    return w, h, zlib.compress(bytes(out), 9)

def text(value): return "(" + re.sub(r"([\\()])", r"\\\1", value) + ")"

def build(pages, target: Path):
    objects = []
    def add(body): objects.append(body); return len(objects)
    def stream(head, data): return f"<< {head} /Length {len(data)} >>\nstream\n".encode() + data + b"\nendstream"
    catalog, tree = add(b""), add(b"")
    font = add(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>")
    kids, all_fields = [], []
    for (w, h, data), page_fields in pages:
        image = add(stream(f"/Type /XObject /Subtype /Image /Width {w} /Height {h} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode", data))
        content = add(stream("", b"q 612 0 0 792 0 0 cm /Page Do Q"))
        page = add(b"")
        widgets = []
        for f in page_fields:
            x0, y0, x1, y1 = f["box"]
            rect = [x0 * SCALE, 792 - y1 * SCALE, x1 * SCALE, 792 - y0 * SCALE]
            rw, rh = rect[2] - rect[0], rect[3] - rect[1]
            # Prose gets paper behind it, as running text cannot follow the printed lines.
            paper = f"1 g 0 0 {rw:.2f} {rh:.2f} re f " if f["multi"] else ""
            look = add(stream(f"/Type /XObject /Subtype /Form /BBox [0 0 {rw:.2f} {rh:.2f}] /Resources << /Font << /Helv {font} 0 R >> >>", (paper + "/Tx BMC EMC").encode()))
            flags = 4096 if f["multi"] else 0
            widgets.append(add((f"<< /Type /Annot /Subtype /Widget /FT /Tx /T {text(f['name'])} /TU {text(f['tip'])} /F 4 /Ff {flags} /P {page} 0 R "
                f"/Rect [{' '.join(f'{v:.2f}' for v in rect)}] /DA (/Helv {f['size']} Tf 0 g) /Q {1 if f['center'] else 0} "
                f"/MK << {'/BG [1]' if f['multi'] else ''} >> {'/MaxLen %d' % f['limit'] if f['limit'] else ''} /AP << /N {look} 0 R >> >>").encode()))
        objects[page - 1] = (f"<< /Type /Page /Parent {tree} 0 R /MediaBox [0 0 612 792] /Tabs /W /Resources << /XObject << /Page {image} 0 R >> >> "
                             f"/Contents {content} 0 R /Annots [{' '.join(f'{n} 0 R' for n in widgets)}] >>").encode()
        kids.append(page); all_fields += widgets
    objects[tree - 1] = f"<< /Type /Pages /Count {len(kids)} /Kids [{' '.join(f'{k} 0 R' for k in kids)}] >>".encode()
    form = add((f"<< /Fields [{' '.join(f'{n} 0 R' for n in all_fields)}] /NeedAppearances true /DA (/Helv 9 Tf 0 g) /DR << /Font << /Helv {font} 0 R >> >> >>").encode())
    objects[catalog - 1] = f"<< /Type /Catalog /Pages {tree} 0 R /AcroForm {form} 0 R /Lang (en) >>".encode()
    out, places = bytearray(b"%PDF-1.7\n%\xe2\xe3\xcf\xd3\n"), []
    for i, body in enumerate(objects, 1):
        places.append(len(out)); out += f"{i} 0 obj\n".encode() + body + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode() + b"".join(f"{p:010} 00000 n \n".encode() for p in places)
    out += f"trailer\n<< /Size {len(objects) + 1} /Root {catalog} 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    target.write_bytes(out)

if __name__ == "__main__":
    if len(sys.argv) != 3: sys.exit(__doc__)
    source, target = Path(sys.argv[1]), Path(sys.argv[2])
    target.mkdir(parents=True, exist_ok=True)
    pages = []
    for title, layout in PAGES:
        fields = []
        layout()
        assert len({f["name"] for f in fields}) == len(fields), title
        pages.append((grey(source / f"{title}.png"), fields))
        build(pages[-1:], target / f"{title} (fillable).pdf")
        print(title, len(fields), "fields")
    names = [f["name"] for _, page in pages for f in page]
    assert len(set(names)) == len(names)
    build(pages, target / "Last Standing player sheets (fillable).pdf")
