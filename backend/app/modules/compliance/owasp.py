"""CWE -> OWASP Top 10 mapping, editions 2021 and 2025 (FR-26).

Both editions use the official "List of Mapped CWEs" of each category (owasp.org/Top10 and
top10.owasp.org/2025), plus a few documented additions for CWEs that AegisCode's engines report
but that are only children of a listed CWE. A finding without a mapping is shown as "unmapped"
(UC-07 A3).
"""

import re
from typing import Final, Literal

OwaspEdition = Literal["2021", "2025"]
OWASP_EDITIONS: Final[tuple[OwaspEdition, ...]] = ("2021", "2025")
DEFAULT_EDITION: Final[OwaspEdition] = "2025"  # plan F7: the default view

OWASP_CATEGORIES: Final[dict[OwaspEdition, dict[str, str]]] = {
    "2021": {
        "A01": "Broken Access Control",
        "A02": "Cryptographic Failures",
        "A03": "Injection",
        "A04": "Insecure Design",
        "A05": "Security Misconfiguration",
        "A06": "Vulnerable and Outdated Components",
        "A07": "Identification and Authentication Failures",
        "A08": "Software and Data Integrity Failures",
        "A09": "Security Logging and Monitoring Failures",
        "A10": "Server-Side Request Forgery",
    },
    "2025": {
        "A01": "Broken Access Control",
        "A02": "Security Misconfiguration",
        "A03": "Software Supply Chain Failures",
        "A04": "Cryptographic Failures",
        "A05": "Injection",
        "A06": "Insecure Design",
        "A07": "Authentication Failures",
        "A08": "Software or Data Integrity Failures",
        "A09": "Security Logging and Alerting Failures",
        "A10": "Mishandling of Exceptional Conditions",
    },
}

# fmt: off
_CWES_BY_CATEGORY: Final[dict[OwaspEdition, dict[str, tuple[int, ...]]]] = {
    "2021": {
        "A01": (22, 23, 35, 59, 200, 201, 219, 264, 275, 276, 284, 285, 352, 359, 377, 402, 425,
                441, 497, 538, 540, 548, 552, 566, 601, 639, 651, 668, 706, 862, 863, 913, 922,
                1275),
        "A02": (261, 296, 310, 319, 321, 322, 323, 324, 325, 326, 327, 328, 329, 330, 331, 335,
                336, 337, 338, 340, 347, 523, 720, 757, 759, 760, 780, 818, 916),
        "A03": (20, 74, 75, 77, 78, 79, 80, 83, 87, 88, 89, 90, 91, 93, 94, 95, 96, 97, 98, 99,
                100, 113, 116, 138, 184, 470, 471, 564, 610, 643, 644, 652, 917),
        "A04": (73, 183, 209, 213, 235, 256, 257, 266, 269, 280, 311, 312, 313, 316, 419, 430,
                434, 444, 451, 472, 501, 522, 525, 539, 579, 598, 602, 642, 646, 650, 653, 656,
                657, 799, 807, 840, 841, 927, 1021, 1173),
        "A05": (2, 11, 13, 15, 16, 260, 315, 520, 526, 537, 541, 547, 611, 614, 756, 776, 942,
                1004, 1032, 1174),
        "A06": (937, 1035, 1104),
        "A07": (255, 259, 287, 288, 290, 294, 295, 297, 300, 302, 304, 306, 307, 346, 384, 521,
                613, 620, 640, 798, 940, 1216),
        "A08": (345, 353, 426, 494, 502, 565, 784, 829, 830, 915),
        "A09": (117, 223, 532, 778),
        "A10": (918,),
    },
    "2025": {
        "A01": (22, 23, 36, 59, 61, 65, 200, 201, 219, 276, 281, 282, 283, 284, 285, 352, 359,
                377, 379, 402, 424, 425, 441, 497, 538, 540, 548, 552, 566, 601, 615, 639, 668,
                732, 749, 862, 863, 918, 922, 1275),
        "A02": (5, 11, 13, 15, 16, 260, 315, 489, 526, 547, 611, 614, 776, 942, 1004, 1174),
        "A03": (447, 1035, 1104, 1329, 1357, 1395),
        "A04": (261, 296, 319, 320, 321, 322, 323, 324, 325, 326, 327, 328, 329, 330, 331, 332,
                334, 335, 336, 337, 338, 340, 342, 347, 523, 757, 759, 760, 780, 916, 1240, 1241),
        "A05": (20, 74, 76, 77, 78, 79, 80, 83, 86, 88, 89, 90, 91, 93, 94, 95, 96, 97, 98, 99,
                103, 104, 112, 113, 114, 115, 116, 129, 159, 470, 493, 500, 564, 610, 643, 644,
                917),
        "A06": (73, 183, 256, 266, 269, 286, 311, 312, 313, 316, 362, 382, 419, 434, 436, 444,
                451, 454, 472, 501, 522, 525, 539, 598, 602, 628, 642, 646, 653, 656, 657, 676,
                693, 799, 807, 841, 1021, 1022, 1125),
        "A07": (258, 259, 287, 288, 289, 290, 291, 293, 294, 295, 297, 298, 299, 300, 302, 303,
                304, 305, 306, 307, 308, 309, 346, 350, 384, 521, 613, 620, 640, 798, 940, 941,
                1390, 1391, 1392, 1393),
        "A08": (345, 353, 426, 427, 494, 502, 506, 509, 565, 784, 829, 830, 915, 926),
        "A09": (117, 221, 223, 532, 778),
        "A10": (209, 215, 234, 235, 248, 252, 274, 280, 369, 390, 391, 394, 396, 397, 460, 476,
                478, 484, 550, 636, 703, 754, 755, 756),
    },
}
# fmt: on

# Additions outside the official lists, for CWEs AegisCode's engines report:
_EXTRA_CATEGORIES: Final[dict[OwaspEdition, dict[int, str]]] = {
    "2021": {
        943: "A03",  # NoSQL injection: child of CWE-74 (Injection)
        1321: "A08",  # prototype pollution: child of CWE-915
        # ZAP reports missing security headers (CSP, X-Content-Type-Options, ...) as CWE-693 and
        # files them under A05:2021 in its own alert tags. (The 2025 lists include CWE-693.)
        693: "A05",
    },
    "2025": {
        943: "A05",  # NoSQL injection: child of CWE-74 (Injection)
        1321: "A08",  # prototype pollution: child of CWE-915
    },
}

_CATEGORY_BY_CWE: Final[dict[OwaspEdition, dict[int, str]]] = {
    edition: {
        **{cwe: category for category, cwes in lists.items() for cwe in cwes},
        **_EXTRA_CATEGORIES[edition],
    }
    for edition, lists in _CWES_BY_CATEGORY.items()
}

# Fallback when the scanner sent no CWE: AegisCode's normalized vulnerability types.
_CWE_BY_VULNERABILITY_TYPE: Final[dict[str, int]] = {
    "sql-injection": 89,
    "nosql-injection": 943,
    "xss": 79,
    "command-injection": 78,
    "code-injection": 94,
    "path-traversal": 22,
    "hardcoded-secret": 798,
    "weak-crypto": 327,
    "weak-hash": 328,
    "insecure-random": 338,
    "prototype-pollution": 1321,
    "open-redirect": 601,
    "ssrf": 918,
    "csrf": 352,
    "xxe": 611,
    "insecure-deserialization": 502,
    "regex-dos": 1333,
}

_CWE_RE = re.compile(r"^CWE-(\d{1,5})$")
_REF_RE = re.compile(r"^(A(?:0[1-9]|10)):(2021|2025)$")


def cwe_number(cwe: str | None) -> int | None:
    match = _CWE_RE.fullmatch(cwe or "")
    return int(match.group(1)) if match else None


def resolve_cwe(cwe: str | None, vulnerability_type: str) -> str | None:
    """The CWE to store: the scanner's, else one derived from the vulnerability type."""
    if cwe_number(cwe) is not None:
        return cwe
    derived = _CWE_BY_VULNERABILITY_TYPE.get(vulnerability_type)
    return f"CWE-{derived}" if derived else None


def owasp_category_for(cwe: str | None, edition: OwaspEdition = DEFAULT_EDITION) -> str | None:
    """'A03' style category id, or None when the CWE is not in that edition's lists."""
    number = cwe_number(cwe)
    return _CATEGORY_BY_CWE[edition].get(number) if number is not None else None


def owasp_category_for_finding(
    cwe: str | None, vulnerability_type: str, edition: OwaspEdition = DEFAULT_EDITION
) -> str | None:
    """Category from the CWE; if that CWE is in no Top 10 list (e.g. CWE-1204, weak IV), from the
    normalized vulnerability type instead ("weak-crypto" -> CWE-327 -> A02:2021 / A04:2025)."""
    category = owasp_category_for(cwe, edition)
    if category is None:
        derived = _CWE_BY_VULNERABILITY_TYPE.get(vulnerability_type)
        category = _CATEGORY_BY_CWE[edition].get(derived) if derived else None
    return category


def parse_owasp_ref(ref: str) -> tuple[str, OwaspEdition] | None:
    """'A05:2025' -> ('A05', '2025'); None if it is not a valid reference."""
    match = _REF_RE.fullmatch(ref)
    if match is None:
        return None
    edition: OwaspEdition = "2021" if match.group(2) == "2021" else "2025"
    return match.group(1), edition


def owasp_categories(
    cwe: str | None, vulnerability_type: str, scanner_refs: list[str] | None = None
) -> dict[OwaspEdition, str | None]:
    """The category per edition (backend plan B5/B7: the table is the source of truth).

    1. the category whose official CWE list contains the CWE;
    2. otherwise the one the scanner's rule declares (e.g. "A04:2025" for CWE-1204, weak IV);
    3. otherwise one derived from the vulnerability type; otherwise None (unmapped).
    """
    declared: dict[OwaspEdition, str] = {}
    for ref in scanner_refs or []:
        parsed = parse_owasp_ref(ref)
        if parsed is not None:
            declared[parsed[1]] = parsed[0]
    result: dict[OwaspEdition, str | None] = {}
    for edition in OWASP_EDITIONS:
        derived = _CWE_BY_VULNERABILITY_TYPE.get(vulnerability_type)
        result[edition] = (
            owasp_category_for(cwe, edition)
            or declared.get(edition)
            or (_CATEGORY_BY_CWE[edition].get(derived) if derived else None)
        )
    return result


def owasp_label(category: str | None, edition: OwaspEdition = DEFAULT_EDITION) -> str | None:
    if category is None:
        return None
    name = OWASP_CATEGORIES[edition].get(category)
    return f"{category}:{edition} {name}" if name else None
