import re
from dataclasses import dataclass, field
from urllib.parse import unquote

from bs4 import BeautifulSoup, NavigableString, Tag
from lat_lon_parser import parse as parse_degrees

# Footnote markers: [12], [a], [note 1], [citation needed], with or without inner spaces.
FOOTNOTE = re.compile(r"\[[^\[\]]*\]")

_SKIPPED_NAMESPACES = (
    "Wikipedia:",
    "Help:",
    "File:",
    "Template:",
    "Special:",
    "Category:",
)

_NOTICE_CLASSES = {"ambox", "metadata", "plainlinks", "box-Multiple_issues"}


def clean_text(text: str) -> str:
    return " ".join(FOOTNOTE.sub("", text).split())


def soup_of(html: str) -> BeautifulSoup:
    return BeautifulSoup(html, "html.parser")


def wiki_title(href: str) -> str | None:
    """The article title an href points to, or None for non-article links."""
    href = unquote(href)
    if "/wiki/" not in href or "redlink=1" in href:
        return None
    title, _, fragment = href.split("/wiki/", 1)[1].partition("#")
    if fragment.startswith("cite_note") or title.startswith(_SKIPPED_NAMESPACES):
        return None
    return title or None


def wiki_url(title: str) -> str:
    return f"https://en.wikipedia.org/wiki/{title}"


def parse_coordinates(soup: BeautifulSoup) -> tuple[float, float] | None:
    """(longitude, latitude) from the first coordinates on the page, rounded to 5 places."""
    lat = soup.find("span", {"class": "latitude"})
    lon = soup.find("span", {"class": "longitude"})
    if not lat or not lon:
        return None
    try:
        return round(parse_degrees(lon.text), 5), round(parse_degrees(lat.text), 5)
    except ValueError:
        return None


def parse_iata(soup: BeautifulSoup) -> str | None:
    link = soup.find("a", href=lambda h: h and "/wiki/IATA_airport_code" in h)
    code_span = link.find_next("span") if link else None
    code = clean_text(code_span.text) if code_span else ""
    return code if re.fullmatch(r"[A-Z0-9]{3}", code) else None


def parse_airline_code(soup: BeautifulSoup) -> str | None:
    """The IATA code, or the ICAO code for an airline without one (Mokulele: IATA None, ICAO MHO)."""
    table = soup.find("table", {"class": "infobox-airline-codes"})
    rows = table.find_all("tr") if table else []
    if len(rows) < 2:
        return None
    headers = [clean_text(th.get_text()) for th in rows[0].find_all("th")]
    codes = dict(zip(headers, (clean_text(td.get_text()) for td in rows[1].find_all("td")), strict=False))
    iata, icao = codes.get("IATA", "")[:2], codes.get("ICAO", "")
    if re.fullmatch(r"[A-Z0-9]{2}", iata):
        return iata
    return icao if re.fullmatch(r"[A-Z]{3}", icao) else None


def _is_destinations_heading(tag: Tag) -> bool:
    heading_id = tag.get("id", "").lower()
    return tag.name in ("h2", "h3", "h4") and "airline" in heading_id and "destination" in heading_id


def _is_airlines_table(table: Tag) -> bool:
    classes = set(table.get("class") or [])
    header = table.find("th")
    return (
        "wikitable" in classes
        and not classes & _NOTICE_CLASSES
        and header is not None
        and "airline" in header.get_text().lower()
    )


NO_DESTINATIONS_SECTION = "No 'Airlines and destinations' section"
# Small airports keep the section with a sentence like "No scheduled flights operate at this airport."
_NO_SERVICE = re.compile(r"\bno (?:\w+ )?scheduled\b", re.I)


def find_destination_rows(soup: BeautifulSoup) -> list[Tag]:
    """
    The first airlines table under any "Airlines and destinations" heading; the passenger table
    comes before cargo. Ranking tables ("Top destinations") have no Airlines column and are skipped.
    """
    headings = soup.find_all(_is_destinations_heading)
    if not headings:
        raise LookupError(NO_DESTINATIONS_SECTION)

    for heading in headings:
        no_service = False
        for element in heading.find_all_next(["table", "h2", "p"]):
            if element.name == "h2":
                break
            if element.name == "p":
                no_service = no_service or bool(_NO_SERVICE.search(element.get_text()))
            elif _is_airlines_table(element):
                return [tr for tr in element.find_all("tr") if tr.find("td")]
            else:
                no_service = False
        if no_service:
            raise LookupError(NO_DESTINATIONS_SECTION)
    raise LookupError("No airlines table in the 'Airlines and destinations' section")


@dataclass
class DestinationRow:
    airline_name: str
    airline_title: str | None
    destination_titles: list[str] = field(default_factory=list)
    markers: dict[str, str] = field(default_factory=dict)
    unknown_labels: list[str] = field(default_factory=list)


# Bold labels in a destinations cell that qualify the destinations after them, and the marker each adds to a code.
ROUTE_MARKERS = {"seasonal": "s", "charter": "c", "seasonal charter": "sc"}
# Labels whose destinations aren't passenger routes, and labels that add nothing to a year-round route.
DROPPED_LABELS = {"cropdusting"}
YEAR_ROUND_LABELS = {"scheduled"}


def _row_cells(tr: Tag) -> list[Tag]:
    return tr.find_all("td", recursive=False) or tr.find_all("td")


def cell_labels(tr: Tag) -> list[str]:
    """Bold and italic text in a row's destinations cell ("Seasonal:", "Charter:"), to tally the markers pages use."""
    cells = _row_cells(tr)
    if len(cells) < 2:
        return []
    return [
        text
        for tag in cells[1].find_all(["b", "strong", "i", "em"])
        if not tag.find_parent("sup") and (text := clean_text(tag.get_text()))
    ]


def parse_destination_row(tr: Tag) -> DestinationRow | None:
    cells = _row_cells(tr)
    if len(cells) < 2:
        return None

    airline_cell, destinations_cell = cells[0], cells[1]
    if not clean_text(airline_cell.get_text()):
        return None
    airline_link = airline_cell.find("a", href=True)
    titles: list[str] = []
    markers: dict[str, str] = {}
    unknown: list[str] = []
    marker = ""
    dropped = False
    for node in destinations_cell.descendants:
        if not isinstance(node, Tag):
            continue
        if node.name in ("br", "li"):
            marker = ""
            dropped = False
        elif node.name in ("b", "strong") and not node.find_parent("sup"):
            text = clean_text(node.get_text())
            label = text.rstrip(":").strip().lower()
            marker = ROUTE_MARKERS.get(label, "")
            dropped = label in DROPPED_LABELS
            if not (marker or dropped or label in YEAR_ROUND_LABELS) and text.endswith(":"):
                unknown.append(text)
        elif dropped:
            continue
        elif node.name == "a" and node.get("href"):
            title = wiki_title(node["href"])
            if title and title not in titles:
                titles.append(title)
                if marker:
                    markers[title] = marker

    return DestinationRow(
        airline_name=clean_text(airline_cell.get_text()),
        airline_title=wiki_title(airline_link["href"]) if airline_link else None,
        destination_titles=titles,
        markers=markers,
        unknown_labels=unknown,
    )


_PROSE_LINK = re.compile(r"\x00(\d+)\x00")


def parse_destination_prose(soup: BeautifulSoup) -> list[DestinationRow]:
    """
    Rows from a section that names its routes in a sentence instead of a table: "United Express
    connects Hays Airport to Denver" or "Lanai Airport is connected to Honolulu by Lanai Airlines,
    and to Kahului by Mokulele Airlines". Any other wording gives no rows.
    """
    rows: dict[str, DestinationRow] = {}
    for heading in soup.find_all(_is_destinations_heading):
        for paragraph in heading.find_all_next(["p", "h2"]):
            if paragraph.name == "h2":
                break
            links: list[tuple[str, str]] = []
            parts: list[str] = []
            for node in paragraph.descendants:
                if node.find_parent("sup"):
                    continue
                if isinstance(node, NavigableString):
                    if not node.find_parent("a"):
                        parts.append(str(node))
                elif node.name == "a" and (title := wiki_title(node.get("href", ""))):
                    parts.append(f"\x00{len(links)}\x00")
                    links.append((title, clean_text(node.get_text())))

            def linked(text: str, links=links) -> list[tuple[str, str]]:
                return [links[int(i)] for i in _PROSE_LINK.findall(text)]

            # Without the linked city some pages add after an airport: "O'Hare International Airport (Chicago)".
            for sentence in re.split(r"(?<=\.)\s+", re.sub(r"\([^)]*\)", "", "".join(parts))):
                if connects := re.search(r"\bconnects\b", sentence):
                    pairs = [(sentence[: connects.start()], sentence[connects.end() :].partition(" to ")[2])]
                elif " is connected to " in sentence:
                    clauses = re.split(r"\bto\b", sentence.partition(" is connected ")[2])
                    pairs = [(by, to) for to, _, by in (clause.partition(" by ") for clause in clauses)]
                else:
                    continue
                for airlines, destinations in pairs:
                    # Wikipedia links an airline once; later mentions are its plain name.
                    for airline_title, airline_name in linked(airlines) + [a for a in links if a[1] in airlines]:
                        row = rows.setdefault(airline_title, DestinationRow(airline_name, airline_title))
                        for title, _ in linked(destinations):
                            if title not in row.destination_titles:
                                row.destination_titles.append(title)
    return [row for row in rows.values() if row.destination_titles]


def parse_destinations(soup: BeautifulSoup) -> list[DestinationRow]:
    """The airlines table's rows, or the section's sentences when it has no table."""
    try:
        return [row for tr in find_destination_rows(soup) if (row := parse_destination_row(tr))]
    except LookupError:
        if rows := parse_destination_prose(soup):
            return rows
        raise


@dataclass
class ListedAirport:
    city: str
    faa: str
    iata: str
    icao: str
    airport_title: str | None
    role: str
    enplanements: int | None


# Each country's list names and orders its columns differently. Lowercase, without spaces around a slash.
_LIST_COLUMNS = {
    "city": (
        "city",
        "city served",
        "city served/location",
        "city/town served",
        "community",
        "location",
        "location served",
    ),
    "faa": ("faa",),
    "iata": ("iata", "iata code"),
    "icao": ("icao", "icao code"),
    "airport": ("airport", "airport name"),
    "role": ("role",),
    "enplanements": ("enplanements",),
}
_LIST_END_SECTIONS = {"Military only airports", "Defunct airports"}


def column_name(cell: Tag) -> str:
    return re.sub(r"\s*/\s*", "/", clean_text(cell.get_text(" "))).lower()


def clean_city(text: str) -> str:
    """
    The city a list names: the first of several, without a district after a dash, a note in brackets
    or a trailing "metropolitan area".
    """
    city = re.split(r"\s+[–—-]\s+|\s*/\s*|\s*\(", text)[0]
    return re.sub(r"\s+metropolitan area$", "", city, flags=re.IGNORECASE)


def parse_airport_list(soup: BeautifulSoup) -> list[ListedAirport]:
    """Rows with an IATA code and an airport link, from every wikitable with an IATA column."""
    tables = []
    for table in soup.find_all("table", {"class": "wikitable"}):
        rows = table.find_all("tr")
        names = [column_name(c) for c in rows[0].find_all(["th", "td"])] if rows else []
        if any(a in names for a in _LIST_COLUMNS["iata"]):
            columns = {
                key: next((names.index(a) for a in aliases if a in names), None)
                for key, aliases in _LIST_COLUMNS.items()
            }
            tables.append((columns, rows[1:]))
    if not tables:
        raise LookupError("No airports table")

    airports = []
    for columns, rows in tables:
        for tr in rows:
            cells = tr.find_all("td")
            if not cells:
                if clean_text(tr.get_text()) in _LIST_END_SECTIONS:
                    break
                continue
            by_key = {key: cells[i] for key, i in columns.items() if i is not None and i < len(cells)}
            text = {key: clean_text(cell.get_text()) for key, cell in by_key.items()}
            link = by_key["airport"].find("a", href=True) if "airport" in by_key else None
            title = wiki_title(link["href"]) if link else None
            # Canada links some small fields to a list page, whose coordinates aren't the airport's.
            if not title or title.startswith("List_of_") or not re.fullmatch(r"(?!TBD)[A-Z]{3}", text.get("iata", "")):
                continue
            count = text.get("enplanements", "").replace(",", "")
            airports.append(
                ListedAirport(
                    city=clean_city(text.get("city", "")),
                    faa=text.get("faa", ""),
                    iata=text["iata"],
                    icao=text.get("icao", ""),
                    airport_title=title,
                    role=text.get("role", ""),
                    enplanements=int(count) if count.isdigit() else None,
                )
            )
    return airports


def parse_list_links(soup: BeautifulSoup, prefix: str) -> list[str]:
    """Distinct article titles starting with prefix, in page order."""
    titles = (wiki_title(a["href"]) for a in soup.find_all("a", href=True))
    return list(dict.fromkeys(t for t in titles if t and t.startswith(prefix)))
