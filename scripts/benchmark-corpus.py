"""Generate shareable text-only PDF and a page oracle. No personal data."""
import json, sys
from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
root = Path(sys.argv[1])
pdfmetrics.registerFont(TTFont("Body", sys.argv[2]))
c = canvas.Canvas(str(root / "corpus.pdf"), invariant=1)
cases = []
def add(group, query, text):
    cases.append(dict(group=group, query=query, page=c.getPageNumber()))
    c.setFont("Body", 11)
    c.drawString(35, 715, text)
    c.showPage()
for n in range(30, 0, -1):
    number = f"11.{n}" if n % 2 else f"11.{n}(8)"
    add("number", number, f"{number}. Найти компоненты тензора в системе координат {n}.")
for i in range(10):
    for letter in ("J", "j"):
        symbol = f"{letter}_{{x{i}}}"
        add("symbol", symbol, f"Формула ({i}) для коэффициента {symbol} = m r^2")
facts=[
 ("Инерция", "Момент инерции равен интегралу квадрата расстояния до оси по массе.", "Сопротивление раскручиванию тела"),
 ("Электроёмкость", "Электроёмкость определяется отношением заряда к напряжению.", "Сколько кулонов на вольт накапливает конденсатор"),
 ("Диполь", "Диполь состоит из пары противоположных равных по модулю зарядов.", "Два разноимённых точечных заряда на расстоянии"),
 ("Парамагнетизм", "Парамагнетизм связан с ориентацией собственных магнитных моментов.", "Почему вещество с постоянными диполями втягивается в поле"),
 ("Диамагнетизм", "Диамагнетизм даёт наведённый момент против внешнего магнитного поля.", "Почему вещество выталкивается из области сильного поля"),
 ("Потенциал", "Потенциал равен потенциальной энергии единичного заряда.", "Энергия на один кулон"),
 ("Теорема Штейнера", "Теорема Штейнера связывает центральную и параллельную ей оси.", "Как пересчитать инерцию при сдвиге оси"),
 ("Центр масс", "Центр масс задаётся средневзвешенным положением частиц.", "Где находится точка равновесия системы грузов"),
 ("Суперпозиция", "Суперпозиция полей означает векторное сложение напряжённостей.", "Как получить суммарное действие нескольких источников"),
 ("Главные оси", "Главные оси образуют базис, в котором тензор инерции диагонален.", "Какие направления обращают центробежные моменты в ноль")]
for term, definition, meaning in facts:
    add("term", term if term != "Инерция" else "Момент инерции", definition)
    page = cases[-1]["page"]
    for prefix in ("", "Объясни простыми словами: ", "Где в конспекте обсуждается: "):
        cases.append(dict(group="semantic",query=prefix+meaning,page=page))
c.save()
assert len(cases)==90
(root/"queries.json").write_text(json.dumps(cases, ensure_ascii=False,indent=2))
