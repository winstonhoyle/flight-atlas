from pathlib import Path

import pytest

from wiki_parse import (
    clean_city,
    clean_text,
    find_destination_rows,
    parse_airline_code,
    parse_airport_list,
    parse_coordinates,
    parse_destination_row,
    parse_destinations,
    parse_iata,
    parse_list_links,
    soup_of,
    wiki_title,
)

FIXTURES = Path(__file__).parent / "fixtures"


def fixture(name: str):
    return soup_of((FIXTURES / name).read_text(encoding="utf-8"))


def html(body: str):
    return soup_of(f"<html><body>{body}</body></html>")


def destinations_page(*tables: str, heading_id: str = "Airlines_and_destinations") -> str:
    return f'<div class="mw-heading mw-heading2"><h2 id="{heading_id}">Airlines and destinations</h2></div>' + "".join(
        tables
    )


def wikitable(*rows: str) -> str:
    return (
        '<table class="wikitable sortable"><tbody><tr><th>Airlines</th><th>Destinations</th></tr>'
        + "".join(rows)
        + "</tbody></table>"
    )


class TestAtlanta:
    soup = fixture("atl.html")

    def test_infobox(self):
        assert parse_iata(self.soup) == "ATL"
        assert parse_coordinates(self.soup) == (-84.42806, 33.63667)

    def test_reads_the_passenger_table_not_cargo(self):
        rows = [parse_destination_row(tr) for tr in find_destination_rows(self.soup)]
        assert [r.airline_name for r in rows][:3] == [
            "Aeroméxico Connect",
            "Air Canada",
            "Air Canada Express",
        ]
        assert len(rows) == 12

    def test_destination_cells_drop_citations_and_keep_seasonal_routes(self):
        rows = {r.airline_name: r for r in map(parse_destination_row, find_destination_rows(self.soup))}
        assert rows["Aeroméxico Connect"].destination_titles == [
            "Bajío_International_Airport",
            "Monterrey_International_Airport",
            "Querétaro_Intercontinental_Airport",
        ]
        # Links can be redirects; the scraper resolves them to the airport article later.
        assert rows["Air Canada"].destination_titles == [
            "Toronto–Pearson",
            "Montréal–Trudeau",
        ]
        assert len(rows["Delta Air Lines"].destination_titles) == 198
        every_title = [t for r in rows.values() for t in r.destination_titles]
        assert not [t for t in every_title if "cite_note" in t or t.startswith("Wikipedia:")]


def test_bethel_skips_the_citations_needed_box():
    soup = fixture("bethel.html")
    rows = [parse_destination_row(tr) for tr in find_destination_rows(soup)]
    assert parse_iata(soup) == "BET"
    assert [r.airline_name for r in rows][0] == "Alaska Airlines"
    assert sum(len(r.destination_titles) for r in rows) == 65


def test_anchorage_ignores_the_refs_column():
    soup = fixture("anchorage.html")
    rows = [parse_destination_row(tr) for tr in find_destination_rows(soup)]
    assert len(rows) == 17
    assert rows[0].destination_titles == ["Vancouver_International_Airport"]


def test_delta_airline_code():
    assert parse_airline_code(fixture("delta.html")) == "DL"


def test_airport_list_skips_state_rows_and_reads_counts():
    airports = parse_airport_list(fixture("airport_list.html"))
    assert len(airports) == 9
    bhm = airports[0]
    assert (bhm.city, bhm.faa, bhm.iata, bhm.icao, bhm.role) == (
        "Birmingham",
        "BHM",
        "BHM",
        "KBHM",
        "P-S",
    )
    assert bhm.airport_title == "Birmingham–Shuttlesworth_International_Airport"
    assert bhm.enplanements == 1596510


def test_mexico_list_keeps_civil_airports_with_an_iata_code():
    airports = parse_airport_list(fixture("mexico_airport_list.html"))
    assert [(a.iata, a.icao, a.airport_title) for a in airports] == [
        ("ACA", "MMAA", "Acapulco_International_Airport"),
        ("MEX", "MMMX", "Mexico_City_International_Airport"),
    ]
    assert (airports[0].city, airports[0].faa, airports[0].role, airports[0].enplanements) == ("Acapulco", "", "", None)


@pytest.mark.parametrize(
    ("cell", "city"),
    [
        ("Buenos Aires metropolitan area", "Buenos Aires"),
        ("Brasília – Lago Sul", "Brasília"),
        ("São Paulo / Guarulhos", "São Paulo"),
        ("Cincinnati/Covington", "Cincinnati"),
        ("Nuuk (Godthåb)", "Nuuk"),
        ("Washington, D.C. / Dulles / Chantilly", "Washington, D.C."),
        ("Winston-Salem", "Winston-Salem"),
    ],
)
def test_clean_city_keeps_one_place(cell, city):
    assert clean_city(cell) == city


@pytest.mark.parametrize(
    "heading", ["City served / location", "City served / Location", "Location served", "City/town served", "LOCATION"]
)
def test_list_reads_the_city_under_each_heading(heading):
    soup = html(
        f'<table class="wikitable"><tr><th>{heading}</th><th>IATA</th><th>Airport name</th></tr>'
        '<tr><td>Bogotá</td><td>BOG</td><td><a href="/wiki/El_Dorado_International_Airport">El Dorado</a></td></tr>'
        "</table>"
    )
    assert [(a.iata, a.city) for a in parse_airport_list(soup)] == [("BOG", "Bogotá")]


def test_canada_list_reads_both_tables_and_skips_list_links():
    airports = parse_airport_list(fixture("canada_airport_list.html"))
    assert [(a.iata, a.icao, a.airport_title, a.city) for a in airports] == [
        ("YXX", "CYXX", "Abbotsford_International_Airport", "Abbotsford"),
        ("YBG", "CYBG", "CFB_Bagotville", "La Baie"),
    ]


def test_list_reads_headings_that_end_in_code():
    soup = html(
        '<table class="wikitable"><tr><th>Airport name</th><th>IATA code</th><th>ICAO code</th></tr>'
        '<tr><td><a href="/wiki/Carrasco_International_Airport">Carrasco</a></td><td>MVD</td><td>SUMU</td></tr></table>'
    )
    assert [(a.iata, a.icao, a.airport_title) for a in parse_airport_list(soup)] == [
        ("MVD", "SUMU", "Carrasco_International_Airport")
    ]


def test_list_links():
    soup = html(
        '<a href="https://en.wikipedia.org/wiki/List_of_airports_in_Canada_(A–B)#A">A</a>'
        '<a href="https://en.wikipedia.org/wiki/List_of_airports_in_Canada_(A–B)#B">B</a>'
        '<a href="/wiki/List_of_airports_in_Canada_(C–D)">C</a>'
        '<a href="/wiki/List_of_heliports_in_Canada">Heliports</a>'
    )
    assert parse_list_links(soup, "List_of_airports_in_Canada_(") == [
        "List_of_airports_in_Canada_(A–B)",
        "List_of_airports_in_Canada_(C–D)",
    ]


@pytest.mark.parametrize(
    "raw, cleaned",
    [
        ("American Airlines[12]", "American Airlines"),
        ("Alaska Airlines [ 82 ]", "Alaska Airlines"),
        ("Ravn Alaska[a][note 1]", "Ravn Alaska"),
        ("Fox Air[citation needed]", "Fox Air"),
        ("  Delta\n Connection  ", "Delta Connection"),
    ],
)
def test_clean_text_strips_footnotes(raw, cleaned):
    assert clean_text(raw) == cleaned


@pytest.mark.parametrize(
    "href, title",
    [
        ("/wiki/Logan_International_Airport", "Logan_International_Airport"),
        (
            "https://en.wikipedia.org/wiki/Montr%C3%A9al%E2%80%93Trudeau_International_Airport",
            "Montréal–Trudeau_International_Airport",
        ),
        (
            "/wiki/Toronto_Pearson_International_Airport#Terminal_1",
            "Toronto_Pearson_International_Airport",
        ),
        ("#cite_note-83", None),
        ("/wiki/Some_Airport#cite_note-5", None),
        ("/wiki/Wikipedia:Citation_needed", None),
        ("/wiki/Help:IPA", None),
        ("/wiki/File:Map.png", None),
        ("https://www.example.com/schedule", None),
        ("https://en.wikipedia.org/wiki/Aerovega?action=edit&redlink=1", None),
    ],
)
def test_wiki_title(href, title):
    assert wiki_title(href) == title


def test_skips_notice_boxes_and_tables_without_a_class():
    soup = html(
        destinations_page(
            '<table class="box-More_citations_needed plainlinks metadata ambox"><tr><td>Box</td></tr></table>',
            "<table><tr><td>layout</td><td>table</td></tr></table>",
            wikitable(
                '<tr><td><a href="/wiki/Ravn_Alaska">Ravn Alaska</a></td>'
                '<td><a href="/wiki/Nome_Airport">Nome</a></td></tr>'
            ),
        )
    )
    rows = find_destination_rows(soup)
    assert parse_destination_row(rows[0]).destination_titles == ["Nome_Airport"]


def test_does_not_wander_into_the_next_section():
    soup = html(
        destinations_page("<p>Service is seasonal.</p>")
        + '<div class="mw-heading mw-heading2"><h2 id="Statistics">Statistics</h2></div>'
        + wikitable("<tr><td>2024</td><td>1,000</td></tr>")
    )
    with pytest.raises(LookupError, match="No airlines table"):
        find_destination_rows(soup)


def test_a_section_saying_there_are_no_scheduled_flights_is_no_service():
    soup = html(destinations_page("<p>No scheduled flights operate at this airport.</p>"))
    with pytest.raises(LookupError, match="No 'Airlines and destinations' section"):
        find_destination_rows(soup)


def test_missing_section():
    with pytest.raises(LookupError, match="No 'Airlines and destinations' section"):
        find_destination_rows(html("<h2 id='History'>History</h2>"))


def test_accepts_heading_variants():
    soup = html(
        destinations_page(
            wikitable("<tr><td>Ravn Alaska</td><td><a href='/wiki/Nome_Airport'>Nome</a></td></tr>"),
            heading_id="Passenger_airlines_and_destinations",
        )
    )
    assert len(find_destination_rows(soup)) == 1


def test_row_with_an_unlinked_airline_and_duplicate_links():
    row = html(
        "<table><tr><td>Fox Air[1]</td><td>"
        "<a href='/wiki/Nome_Airport'>Nome</a>, Seasonal: <a href='/wiki/Nome_Airport'>Nome</a>"
        "<sup><a href='#cite_note-1'>[1]</a></sup> "
        "<a href='/wiki/Wikipedia:Citation_needed'>citation needed</a></td></tr></table>"
    ).find("tr")
    parsed = parse_destination_row(row)
    assert parsed.airline_name == "Fox Air"
    assert parsed.airline_title is None
    assert parsed.destination_titles == ["Nome_Airport"]


def test_row_without_two_cells():
    assert parse_destination_row(html("<table><tr><td colspan='2'>Cargo</td></tr></table>").find("tr")) is None


def test_blank_row():
    assert parse_destination_row(html("<table><tr><td>\n</td><td>\n</td></tr></table>").find("tr")) is None


@pytest.mark.parametrize(
    "lat, lon, expected",
    [
        ("33°38′12″N", "84°25′41″W", (-84.42806, 33.63667)),
        ("60.77861°N", "161.83722°W", (-161.83722, 60.77861)),
        ("not a coordinate", "84°25′41″W", None),
    ],
)
def test_coordinates(lat, lon, expected):
    soup = html(f'<span class="latitude">{lat}</span><span class="longitude">{lon}</span>')
    assert parse_coordinates(soup) == expected


def test_page_without_coordinates():
    assert parse_coordinates(html("<p>No infobox</p>")) is None


@pytest.mark.parametrize(
    "cell, code",
    [("ATL[1]", "ATL"), ("none", None), ("", None)],
)
def test_iata(cell, code):
    soup = html(f'<a href="/wiki/IATA_airport_code">IATA</a>: <span>{cell}</span>')
    assert parse_iata(soup) == code


def test_iata_missing():
    assert parse_iata(html("<p>No codes</p>")) is None


@pytest.mark.parametrize(
    "iata, icao, code",
    [("DL[1]", "DAL", "DL"), ("3M", "SIL", "3M"), ("None", "MHO", "MHO"), ("—", "DAL", "DAL"), ("None", "None", None)],
)
def test_airline_code(iata, icao, code):
    soup = html(
        '<table class="infobox-airline-codes"><tr><th>IATA</th><th>ICAO</th><th>Call sign</th></tr>'
        f"<tr><td>{iata}</td><td>{icao}</td><td>MAHALO</td></tr></table>"
    )
    assert parse_airline_code(soup) == code


def test_airline_code_by_column_header():
    soup = html(
        '<table class="infobox-airline-codes"><tr><th>ICAO</th><th>IATA</th></tr>'
        "<tr><td>WSG[1]</td><td>WP</td></tr></table>"
    )
    assert parse_airline_code(soup) == "WP"


def test_airline_without_codes_box():
    assert parse_airline_code(html("<p>Charter operator</p>")) is None


def test_skips_a_ranking_table_without_an_airlines_column():
    ranking = (
        '<table class="wikitable"><tr><th>Rank</th><th>Destination</th><th>Passengers</th></tr>'
        "<tr><td>1</td><td><a href='/wiki/Peach_Springs_Airport'>Peach Springs</a></td><td>330</td></tr></table>"
    )
    with pytest.raises(LookupError, match="No airlines table"):
        find_destination_rows(html(destinations_page(ranking)))


def test_tries_each_destinations_heading_until_one_has_a_table():
    soup = html(
        destinations_page("<p>Service history.</p>", heading_id="Airlines_and_destinations:_past_&_present")
        + '<div class="mw-heading mw-heading2"><h2 id="Airline_and_destination">Airline and destination</h2></div>'
        + wikitable(
            "<tr><td><a href='/wiki/American_Eagle_(airline_brand)'>American Eagle</a></td>"
            "<td><a href='/wiki/Dallas/Fort_Worth_International_Airport'>Dallas/Fort Worth</a></td></tr>"
        )
    )
    row = parse_destination_row(find_destination_rows(soup)[0])
    assert row.destination_titles == ["Dallas/Fort_Worth_International_Airport"]


def test_seasonal_and_charter_labels_mark_the_destinations_after_them():
    cell = (
        '<a href="/wiki/A_Airport">A</a><sup><a href="#cite_note-1">[1]</a></sup>'
        '<br><b>Seasonal:</b> <a href="/wiki/B_Airport">B</a>, <a href="/wiki/C_Airport">C</a>'
        '<br><b>Charter:</b> <a href="/wiki/D_Airport">D</a>'
        '<br><b>Seasonal charter:</b> <a href="/wiki/E_Airport">E</a>'
        '<br><b>Begins June:</b> <a href="/wiki/F_Airport">F</a>'
        "<sup><i>[citation needed]</i></sup>"
    )
    row = parse_destination_row(
        html(f'<table><tr><td><a href="/wiki/Air">Air</a></td><td>{cell}</td></tr></table>').find("tr")
    )
    assert row.destination_titles == [f"{c}_Airport" for c in "ABCDEF"]
    assert row.markers == {"B_Airport": "s", "C_Airport": "s", "D_Airport": "c", "E_Airport": "sc"}
    assert row.unknown_labels == ["Begins June:"]


def test_cropdusting_destinations_are_dropped_and_scheduled_is_year_round():
    cell = (
        '<a href="/wiki/A_Airport">A</a>'
        '<br><b>Cropdusting:</b> <a href="/wiki/B_Airport">B</a>'
        '<br><b>Scheduled:</b> <a href="/wiki/C_Airport">C</a>'
    )
    row = parse_destination_row(
        html(f'<table><tr><td><a href="/wiki/Air">Air</a></td><td>{cell}</td></tr></table>').find("tr")
    )
    assert row.destination_titles == ["A_Airport", "C_Airport"]
    assert row.markers == {}
    assert row.unknown_labels == []


def link(title: str) -> str:
    return f'<a href="/wiki/{title}">{title.replace("_", " ")}</a>'


def test_reads_a_sentence_that_names_the_airline_first():
    prose = (
        f"<p>{link('United_Express')} connects Salina Airport to {link('Denver_International_Airport')},"
        f'<sup><a href="#cite_note-9">[9]</a></sup> and {link("O'Hare_International_Airport")} ({link("Chicago")}).'
        f" Great Lakes once flew to {link('Kansas_City_International_Airport')}.</p>"
    )
    rows = parse_destinations(html(destinations_page(prose)))
    assert [(r.airline_name, r.airline_title, r.destination_titles) for r in rows] == [
        ("United Express", "United_Express", ["Denver_International_Airport", "O'Hare_International_Airport"])
    ]


def test_reads_a_sentence_that_names_the_airlines_after_each_destination():
    prose = (
        f"<p>Molokai Airport is connected to {link('Honolulu_Airport')} by {link('Lanai_Airlines')} and"
        f" {link('Mokulele_Airlines')}, and to {link('Kahului_Airport')} by Mokulele Airlines.</p>"
    )
    rows = parse_destinations(html(destinations_page(prose)))
    assert {r.airline_title: r.destination_titles for r in rows} == {
        "Lanai_Airlines": ["Honolulu_Airport"],
        "Mokulele_Airlines": ["Honolulu_Airport", "Kahului_Airport"],
    }


@pytest.mark.parametrize(
    "prose, error",
    [
        (f"<p>{link('Sun_Country_Airlines')} was the last airline to fly here.</p>", "No airlines table"),
        ("<p>As of 2024, there are no regular scheduled services.</p>", "No 'Airlines and destinations' section"),
    ],
)
def test_other_prose_gives_no_routes(prose, error):
    with pytest.raises(LookupError, match=error):
        parse_destinations(html(destinations_page(prose)))
