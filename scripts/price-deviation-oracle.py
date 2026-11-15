"""Independent Decimal oracle for synthetic Harga Timpang vectors (stdin -> stdout).

Each vector holds Komponen Item as {bab, category, volume, oe, offer}. A Komponen Item is Timpang
only when the offer is above 110% of OE; Material and Jasa are judged and summed apart.
"""
import json
import sys
from decimal import Decimal, localcontext, ROUND_HALF_EVEN

LIMIT = Decimal("1.1")


def calculate(vector):
    with localcontext() as context:
        context.prec = 50
        context.rounding = ROUND_HALF_EVEN
        zero = lambda: {"MATERIAL": Decimal(0), "SERVICE": Decimal(0)}
        sections, totals = {}, {"oe": zero(), "offer": zero()}
        timpang = {"MATERIAL": 0, "SERVICE": 0}
        for line in vector["components"]:
            section = sections.setdefault(line["bab"], {"oe": zero(), "offer": zero()})
            oe, offer, volume = (Decimal(line[k]) for k in ["oe", "offer", "volume"])
            category = line["category"]
            if offer > oe * LIMIT:
                timpang[category] += 1
            for sums in (section, totals):
                sums["oe"][category] += volume * oe
                sums["offer"][category] += volume * offer
        text = lambda sums: {
            side: {category: format(value, "f") for category, value in values.items()}
            for side, values in sums.items()
        }
        return {
            "sections": {bab: text(sums) for bab, sums in sections.items()},
            "totals": text(totals),
            "timpang": timpang,
        }


if __name__ == "__main__":
    print(json.dumps([{"vendor": v["vendor"], "expected": calculate(v)} for v in json.load(sys.stdin)], indent=2))
