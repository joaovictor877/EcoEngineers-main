"""
Caixa de comando da esteira SmartIA - corte a laser em chapa de 3 mm.

Gera, a partir das mesmas medidas:
  caixa_smartia.dxf   -> as 6 pecas lado a lado (camadas CORTE, GRAVACAO, INFO)
  caixa_smartia.svg   -> previa do DXF
  caixa_smartia.scad  -> projeto 3D montado (abrir no OpenSCAD)
  caixa_smartia.json  -> geometria usada pela visualizacao 3D

Caixa lisa, colada de topo: base e tampa inteiras (180 x 136); frente e
fundo (180 x 78) entre elas; laterais (130 x 78) entre frente e fundo.
So a frente tem furos (tela, LEDs e botao).

Medidas das pecas internas (padrao; confira com paquimetro):
  Arduino UNO 68,6 x 53,4 mm (furos oficiais) em espacadores M3 de 10 mm
  Protoboard 400 furos 82,5 x 54,5 mm com o ESP32
  Modulo rele 1 canal 50 x 26 mm | HX711 34 x 21 mm
  LCD 16x2 I2C: placa 80 x 36 (furos 75 x 31), moldura 71 x 24 x 7 mm
  Botao redondo 20 mm | LEDs 5 mm

Uso: python gerar_caixa.py
"""
import json
import math
import os

AQUI = os.path.dirname(os.path.abspath(__file__))

# ── Medidas gerais (mm) ──────────────────────────────────────
T = 3.0                       # espessura da chapa
W, D, H = 180.0, 136.0, 84.0  # largura, profundidade, altura (externas)
FINGER_MIN = 10.0             # largura minima de cada dente

# Arduino UNO: canto inferior esquerdo da placa (vista de cima), USB virada p/ a lateral esquerda
UNO_X, UNO_Y = 12.0, D - T - 3.0 - 53.4
ESPACADOR = 10.0              # altura dos espacadores M3 do UNO
UNO_FUROS = [(14.0, 2.5), (15.3, 50.7), (66.1, 7.6), (66.1, 35.5)]


# ── Primitivas ───────────────────────────────────────────────
def circ(x, y, d):
    return {"t": "c", "x": x, "y": y, "r": d / 2}


def ret(x, y, w, h, r=0.0):
    """Retangulo centrado em (x, y), cantos com raio r."""
    return {"t": "r", "x": x, "y": y, "w": w, "h": h, "rr": r}


def txt(x, y, h, s, alin="centro"):
    return {"t": "txt", "x": x, "y": y, "h": h, "s": s, "a": alin}


def linha(x1, y1, x2, y2):
    return {"t": "l", "p": [x1, y1, x2, y2]}


def contorno(x0, y0, x1, y1):
    return {"t": "box", "p": [x0, y0, x1, y1]}


def anel(x, y, r):
    return {"t": "ring", "x": x, "y": y, "r": r}


# ── Dentes ───────────────────────────────────────────────────
def n_dentes(L):
    n = int(L // FINGER_MIN)
    if n % 2 == 0:
        n -= 1
    return max(3, n)


def profundidade(modo, i):
    fora = (i % 2 == 0) if modo == "fora" else (i % 2 == 1)
    return 0.0 if fora else T


def contorno_dentado(w, h, modos):
    """modos: dict bottom/right/top/left -> 'fora' (dentes nas pontas) ou 'dentro'."""
    ordem = ["bottom", "right", "top", "left"]
    comp = {"bottom": w, "right": h, "top": w, "left": h}
    ponta = {k: profundidade(modos[k], 0) for k in ordem}  # simetrico: inicio = fim

    def mapear(k, t, d):
        if k == "bottom":
            return (t, d)
        if k == "right":
            return (w - d, t)
        if k == "top":
            return (w - t, h - d)
        return (d, h - t)

    pts = []
    for idx, k in enumerate(ordem):
        L = comp[k]
        n = n_dentes(L)
        f = L / n
        ant = ordem[idx - 1]
        prox = ordem[(idx + 1) % 4]
        local = [(ponta[ant], profundidade(modos[k], 0))]
        for i in range(1, n):
            d0, d1 = profundidade(modos[k], i - 1), profundidade(modos[k], i)
            local.append((i * f, d0))
            local.append((i * f, d1))
        local.append((L - ponta[prox], profundidade(modos[k], n - 1)))
        for t, d in local:
            p = mapear(k, t, d)
            if not pts or (abs(pts[-1][0] - p[0]) > 1e-9 or abs(pts[-1][1] - p[1]) > 1e-9):
                pts.append(p)
    if abs(pts[0][0] - pts[-1][0]) < 1e-9 and abs(pts[0][1] - pts[-1][1]) < 1e-9:
        pts.pop()
    return [[round(x, 4), round(y, 4)] for x, y in pts]


# ── Pecas ────────────────────────────────────────────────────
def pecas():
    """Caixa colada de topo: base e tampa inteiras; frente e fundo entre elas;
    laterais entre frente e fundo. So a frente tem furos."""
    P = []
    hi = H - 2 * T            # altura das pecas que ficam entre base e tampa
    di = D - 2 * T            # largura das laterais

    def ret_liso(w, h):
        return [[0, 0], [w, 0], [w, h], [0, h]]

    # FRENTE (vista de fora): u = x, v = z - T
    lcd_c = (52.0, 44.0 - T)
    furos = [ret(lcd_c[0], lcd_c[1], 72.0, 25.0, 1.0)]
    for dx in (-37.5, 37.5):
        for dy in (-15.5, 15.5):
            furos.append(circ(lcd_c[0] + dx, lcd_c[1] + dy, 3.2))
    grav = [txt(lcd_c[0], 70.0 - T, 5.0, "SmartIA"), txt(lcd_c[0], 21.0 - T, 3.5, "BALANCA"),
            linha(96.0, 18.0 - T, 96.0, 70.0 - T)]
    for z, nome in ((60.0, "OK"), (44.0, "ALERTA"), (28.0, "ERRO")):
        furos.append(circ(112.0, z - T, 5.2))
        grav += [anel(112.0, z - T, 5.0), txt(120.0, z - T - 2.0, 4.0, nome, "esq")]
    furos.append(circ(160.0, 47.0 - T, 20.2))
    grav += [anel(160.0, 47.0 - T, 14.1), txt(160.0, 26.0 - T, 4.0, "LIGA")]
    P.append({"nome": "FRENTE", "w": W, "h": hi, "furos": furos, "grav": grav,
              "m": [[1, 0, 0, 0], [0, 0, 1, 0], [0, 1, 0, T]]})

    P.append({"nome": "FUNDO", "w": W, "h": hi, "furos": [], "grav": [],
              "m": [[-1, 0, 0, W], [0, 0, -1, D], [0, 1, 0, T]]})
    P.append({"nome": "LATERAL ESQ", "w": di, "h": hi, "furos": [], "grav": [],
              "m": [[0, 0, 1, 0], [-1, 0, 0, D - T], [0, 1, 0, T]]})
    P.append({"nome": "LATERAL DIR", "w": di, "h": hi, "furos": [], "grav": [],
              "m": [[0, 0, -1, W], [1, 0, 0, T], [0, 1, 0, T]]})
    P.append({"nome": "BASE", "w": W, "h": D, "furos": [], "grav": [],
              "m": [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]]})
    P.append({"nome": "TAMPA", "w": W, "h": D, "furos": [], "grav": [],
              "m": [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, -1, H]]})

    for p in P:
        p["contorno"] = ret_liso(p["w"], p["h"])
    return P


# ── DXF (R12) ────────────────────────────────────────────────
class Dxf:
    def __init__(self):
        self.e = []

    def _p(self, *v):
        self.e.extend(str(x) for x in v)

    def line(self, lay, a, b):
        self._p(0, "LINE", 8, lay, 10, f"{a[0]:.4f}", 20, f"{a[1]:.4f}", 30, 0,
                11, f"{b[0]:.4f}", 21, f"{b[1]:.4f}", 31, 0)

    def circle(self, lay, c, r):
        self._p(0, "CIRCLE", 8, lay, 10, f"{c[0]:.4f}", 20, f"{c[1]:.4f}", 30, 0, 40, f"{r:.4f}")

    def arc(self, lay, c, r, a0, a1):
        self._p(0, "ARC", 8, lay, 10, f"{c[0]:.4f}", 20, f"{c[1]:.4f}", 30, 0, 40, f"{r:.4f}", 50, a0, 51, a1)

    def text(self, lay, p, h, s, alin):
        if alin == "centro":
            self._p(0, "TEXT", 8, lay, 10, f"{p[0]:.4f}", 20, f"{p[1]:.4f}", 30, 0, 40, h, 1, s,
                    72, 1, 11, f"{p[0]:.4f}", 21, f"{p[1]:.4f}", 31, 0)
        else:
            self._p(0, "TEXT", 8, lay, 10, f"{p[0]:.4f}", 20, f"{p[1]:.4f}", 30, 0, 40, h, 1, s)

    def rect(self, lay, o, it):
        cx, cy, w, h, r = o[0] + it["x"], o[1] + it["y"], it["w"], it["h"], it["rr"]
        x0, y0, x1, y1 = cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2
        if r <= 0:
            for a, b in (((x0, y0), (x1, y0)), ((x1, y0), (x1, y1)), ((x1, y1), (x0, y1)), ((x0, y1), (x0, y0))):
                self.line(lay, a, b)
            return
        if abs(x1 - x0 - 2 * r) > 1e-6:
            self.line(lay, (x0 + r, y0), (x1 - r, y0))
            self.line(lay, (x1 - r, y1), (x0 + r, y1))
        if abs(y1 - y0 - 2 * r) > 1e-6:
            self.line(lay, (x1, y0 + r), (x1, y1 - r))
            self.line(lay, (x0, y1 - r), (x0, y0 + r))
        self.arc(lay, (x1 - r, y0 + r), r, 270, 360)
        self.arc(lay, (x1 - r, y1 - r), r, 0, 90)
        self.arc(lay, (x0 + r, y1 - r), r, 90, 180)
        self.arc(lay, (x0 + r, y0 + r), r, 180, 270)

    def texto(self):
        cab = ["0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1009", "0", "ENDSEC",
               "0", "SECTION", "2", "TABLES", "0", "TABLE", "2", "LAYER", "70", "3"]
        for nome, cor in (("CORTE", 1), ("GRAVACAO", 5), ("INFO", 8)):
            cab += ["0", "LAYER", "2", nome, "70", "0", "62", str(cor), "6", "CONTINUOUS"]
        cab += ["0", "ENDTAB", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES"]
        return "\n".join(cab + self.e + ["0", "ENDSEC", "0", "EOF"]) + "\n"


def desenhar_item(dx, lay, o, it):
    if it["t"] == "c":
        dx.circle(lay, (o[0] + it["x"], o[1] + it["y"]), it["r"])
    elif it["t"] == "ring":
        dx.circle(lay, (o[0] + it["x"], o[1] + it["y"]), it["r"])
    elif it["t"] == "r":
        dx.rect(lay, o, it)
    elif it["t"] == "txt":
        dx.text(lay, (o[0] + it["x"], o[1] + it["y"]), it["h"], it["s"], it["a"])
    elif it["t"] == "l":
        x1, y1, x2, y2 = it["p"]
        dx.line(lay, (o[0] + x1, o[1] + y1), (o[0] + x2, o[1] + y2))
    elif it["t"] == "box":
        x0, y0, x1, y1 = it["p"]
        dx.rect(lay, o, {"x": (x0 + x1) / 2, "y": (y0 + y1) / 2, "w": x1 - x0, "h": y1 - y0, "rr": 0})


def layout(P):
    """Posicao de cada peca na chapa (gap de 8 mm)."""
    g = 8.0
    pos = {
        "FRENTE": (0, 0), "FUNDO": (W + g, 0),
        "LATERAL ESQ": (0, H + g + 6), "LATERAL DIR": (D - 2 * T + g, H + g + 6),
        "BASE": (0, 2 * (H + g + 6)), "TAMPA": (W + g, 2 * (H + g + 6)),
    }
    return pos


def gerar_dxf(P):
    dx = Dxf()
    pos = layout(P)
    for p in P:
        o = pos[p["nome"]]
        pts = p["contorno"]
        for i in range(len(pts)):
            a, b = pts[i], pts[(i + 1) % len(pts)]
            dx.line("CORTE", (o[0] + a[0], o[1] + a[1]), (o[0] + b[0], o[1] + b[1]))
        for it in p["furos"]:
            desenhar_item(dx, "CORTE", o, it)
        for it in p["grav"]:
            desenhar_item(dx, "GRAVACAO", o, it)
        dx.text("INFO", (o[0] + p["w"] / 2, o[1] - 5), 3.5, p["nome"], "centro")
    return dx.texto()


# ── SVG (previa da chapa) ────────────────────────────────────
def gerar_svg(P):
    pos = layout(P)
    larg = 2 * W + 8 + 10
    alt = 2 * (H + 14) + D + 20
    s = []

    def X(o, x):
        return o[0] + x

    def Y(o, y):
        return alt - 10 - (o[1] + y)

    for p in P:
        o = pos[p["nome"]]
        s.append('<polygon fill="#f4efe6" stroke="#c62828" stroke-width="0.4" points="'
                 + " ".join(f"{X(o, x):.2f},{Y(o, y):.2f}" for x, y in p["contorno"]) + '"/>')
        for lst, cor in ((p["furos"], "#c62828"), (p["grav"], "#1565c0")):
            for it in lst:
                if it["t"] in ("c", "ring"):
                    s.append(f'<circle cx="{X(o, it["x"]):.2f}" cy="{Y(o, it["y"]):.2f}" r="{it["r"]}" fill="{"#fff" if it["t"] == "c" else "none"}" stroke="{cor}" stroke-width="0.35"/>')
                elif it["t"] == "r":
                    s.append(f'<rect x="{X(o, it["x"] - it["w"] / 2):.2f}" y="{Y(o, it["y"] + it["h"] / 2):.2f}" width="{it["w"]}" height="{it["h"]}" rx="{it["rr"]}" fill="#fff" stroke="{cor}" stroke-width="0.35"/>')
                elif it["t"] == "box":
                    x0, y0, x1, y1 = it["p"]
                    s.append(f'<rect x="{X(o, x0):.2f}" y="{Y(o, y1):.2f}" width="{x1 - x0}" height="{y1 - y0}" fill="none" stroke="{cor}" stroke-width="0.3" stroke-dasharray="2 1"/>')
                elif it["t"] == "l":
                    x1, y1, x2, y2 = it["p"]
                    s.append(f'<line x1="{X(o, x1)}" y1="{Y(o, y1)}" x2="{X(o, x2)}" y2="{Y(o, y2)}" stroke="{cor}" stroke-width="0.35"/>')
                elif it["t"] == "txt":
                    anc = "middle" if it["a"] == "centro" else "start"
                    s.append(f'<text x="{X(o, it["x"]):.2f}" y="{Y(o, it["y"]):.2f}" font-size="{it["h"] * 1.35}" text-anchor="{anc}" font-family="Arial" fill="{cor}">{it["s"]}</text>')
        s.append(f'<text x="{X(o, p["w"] / 2):.2f}" y="{Y(o, -5):.2f}" font-size="4.5" text-anchor="middle" font-family="Arial" font-weight="bold" fill="#555">{p["nome"]}</text>')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-5 0 {larg} {alt}" width="{larg * 3.2:.0f}" height="{alt * 3.2:.0f}">'
            f'<rect x="-5" y="0" width="{larg}" height="{alt}" fill="#fff"/>' + "".join(s) + "</svg>\n")


# ── OpenSCAD (3D montado) ────────────────────────────────────
def gerar_scad(P):
    L = ["// Caixa de comando SmartIA - gerado por gerar_caixa.py (mm)",
         f"T = {T}; // espessura da chapa",
         "explodir = 0; // ponha 20 para ver as pecas separadas", "$fn = 48;", ""]
    normais = {"FRENTE": (0, -1, 0), "FUNDO": (0, 1, 0), "LATERAL ESQ": (-1, 0, 0),
               "LATERAL DIR": (1, 0, 0), "BASE": (0, 0, -1), "TAMPA": (0, 0, 1)}

    def item2d(it):
        if it["t"] == "c":
            return f"translate([{it['x']},{it['y']}]) circle(r={it['r']});"
        if it["t"] == "r":
            r = it["rr"]
            if r > 0:
                return (f"translate([{it['x']},{it['y']}]) offset(r={r}) "
                        f"square([{max(it['w'] - 2 * r, 0.01)},{max(it['h'] - 2 * r, 0.01)}], center=true);")
            return f"translate([{it['x']},{it['y']}]) square([{it['w']},{it['h']}], center=true);"
        return ""

    cores = {"FRENTE": "#2b2b2b", "FUNDO": "#3a3a3a", "LATERAL ESQ": "#333", "LATERAL DIR": "#333",
             "BASE": "#444", "TAMPA": "#2b2b2b"}
    for p in P:
        nome = p["nome"].replace(" ", "_").lower()
        m = p["m"]
        n = normais[p["nome"]]
        L.append(f"module {nome}() {{")
        L.append(f"  translate(explodir*[{n[0]},{n[1]},{n[2]}]) multmatrix([[{m[0][0]},{m[0][1]},{m[0][2]},{m[0][3]}],[{m[1][0]},{m[1][1]},{m[1][2]},{m[1][3]}],[{m[2][0]},{m[2][1]},{m[2][2]},{m[2][3]}],[0,0,0,1]])")
        L.append("  linear_extrude(height=T) difference() {")
        L.append("    polygon(" + json.dumps(p["contorno"]) + ");")
        for it in p["furos"]:
            L.append("    " + item2d(it))
        L.append("  }")
        L.append("}")
        L.append(f'color("{cores[p["nome"]]}") {nome}();')
        L.append("")

    L += ["// ── Pecas internas (so para conferir o espaco) ──",
          "mostrar_pecas = true;",
          "if (mostrar_pecas) {",
          f"  color(\"#1b5e9e\") translate([{UNO_X},{UNO_Y},{T + ESPACADOR}]) cube([68.6,53.4,1.6]); // UNO",
          f"  color(\"#9e9e9e\") translate([{UNO_X - 6.2},{UNO_Y + 38.1},{T + ESPACADOR + 1.6}]) cube([16,12.1,10.9]); // USB",
          f"  color(\"#222\") translate([{UNO_X - 1.8},{UNO_Y + 3.3},{T + ESPACADOR + 1.6}]) cube([13.7,8.9,11]); // P4",
          f"  for (f = {json.dumps(UNO_FUROS)}) color(\"white\") translate([{UNO_X}+f[0],{UNO_Y}+f[1],{T}]) cylinder(r=2.5,h={ESPACADOR}, $fn=6);",
          "  color(\"#f5f5f5\") translate([82,76,3]) cube([82.5,54.5,9.5]); // protoboard",
          "  color(\"#263238\") translate([96,89,12.5]) cube([55,28,1.6]); // ESP32",
          "  color(\"#1565c0\") translate([100,40,3]) cube([50,26,1.6]); // rele (placa)",
          "  color(\"#0d47a1\") translate([104,45,4.6]) cube([19,15.5,15.5]); // rele",
          "  color(\"#2e7d32\") translate([20,42,3]) cube([34,21,1.6]); // HX711",
          "  color(\"#ff9800\") for (i=[0:2]) translate([156,42+i*10,3]) cube([18,8,8]); // Wagos",
          "  color(\"#111\") translate([16.5,0,32]) cube([71,7,24]); // LCD moldura",
          "  color(\"#2e7d32\") translate([12,7,26]) cube([80,1.6,36]); // LCD placa",
          "  color(\"#222\") translate([20,8.6,40]) cube([42,12,19]); // modulo I2C",
          "  color(\"#c62828\") translate([160,-2,47]) rotate([-90,0,0]) cylinder(r=11,h=2); // botao",
          "  color(\"#424242\") translate([160,3,47]) rotate([-90,0,0]) cylinder(r=10,h=24);",
          "  for (l = [[60,\"#43a047\"],[44,\"#fbc02d\"],[28,\"#e53935\"]]) color(l[1]) translate([112,-1,l[0]]) rotate([-90,0,0]) cylinder(r=2.5,h=9);",
          "}", ""]
    return "\n".join(L)


if __name__ == "__main__":
    P = pecas()
    with open(os.path.join(AQUI, "caixa_smartia.dxf"), "w", encoding="ascii") as fh:
        fh.write(gerar_dxf(P))
    with open(os.path.join(AQUI, "caixa_smartia.svg"), "w", encoding="utf-8") as fh:
        fh.write(gerar_svg(P))
    with open(os.path.join(AQUI, "caixa_smartia.scad"), "w", encoding="utf-8") as fh:
        fh.write(gerar_scad(P))
    with open(os.path.join(AQUI, "caixa_smartia.json"), "w", encoding="utf-8") as fh:
        json.dump({"T": T, "W": W, "D": D, "H": H, "uno": [UNO_X, UNO_Y], "espacador": ESPACADOR,
                   "pecas": P}, fh)
    print(f"Caixa {W:.0f} x {D:.0f} x {H:.0f} mm (externa), chapa {T} mm")
    for p in P:
        print(f"  {p['nome']:12s} {p['w']:.0f} x {p['h']:.0f} mm  ({len(p['contorno'])} pontos no contorno)")
