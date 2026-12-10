"""Invitation card designs — the single catalog the API, the public page and the clients share.

The look of each design is in ``templates/invitation_cards/card.html`` (``.d-<code>`` styles).
The six directions follow the Vimora invitation templates (used with the author's permission).
"""

DESIGNS = [
    {
        "code": "uzbek",
        "name": "Milliy naqsh",
        "description": "Naqshinkor ramka, ikki ism va qum rangli fon",
        "colors": ["#f3eadc", "#6e2c32", "#c4a15a"],
    },
    {
        "code": "luxury_gold",
        "name": "Oltin hashamat",
        "description": "Krem fon, oltin chiziqlar va katta muqova surati",
        "colors": ["#f4efe6", "#b0894d", "#1c1710"],
    },
    {
        "code": "royal",
        "name": "Qirollik kechasi",
        "description": "To'q fon, oltin harflar, kinematografik muqova",
        "colors": ["#110e14", "#c9a15b", "#f3ead9"],
    },
    {
        "code": "floral",
        "name": "Gulli romantika",
        "description": "Pushti ohanglar, gumbazsimon karta va gullar",
        "colors": ["#fbf4f2", "#8a4450", "#e7b7bf"],
    },
    {
        "code": "islamic",
        "name": "Islomiy nafislik",
        "description": "Sakkiz qirrali medalyon, firuza va fil suyagi ranglari",
        "colors": ["#f4f1e8", "#1f4a4a", "#c9b27a"],
    },
    {
        "code": "minimal",
        "name": "Oq minimal",
        "description": "Ko'p bo'sh joy, ingichka shrift, ortiqcha bezaksiz",
        "colors": ["#ffffff", "#222222", "#999999"],
    },
]

DESIGN_CHOICES = [(d["code"], d["name"]) for d in DESIGNS]
DESIGN_CODES = frozenset(code for code, _ in DESIGN_CHOICES)
