"""Check interpolation names and share translation keys across languages."""
import re

from content_io import SOURCE, check, expand, read


def fields(text):
    return sorted(re.findall(r"\{\w+\}", text))


def validate_text(code, text, label):
    check(isinstance(text, str) and text.strip() and text == text.strip(), f"{code}: {label} blank or padded")
    check(not re.search(r"[{}\uFFFD\x00-\x08\x0b-\x1f]", re.sub(r"\{[a-zA-Z_]\w*\}", "", text)),
          f"{code}: {label} malformed placeholders or character")
    check(code == "ko" or not re.search("[가-힣]", text), f"{code}: {label} untranslated Korean")


def load_languages(backflip):
    langs = {p.stem: expand(read(f"locales/{p.stem}"), backflip)
             for p in sorted((SOURCE / "locales").glob("*.yml"))}
    primary = langs["en"]["messages"]
    for code, lang in langs.items():
        check(lang.get("jumpStyle", "spaced") in {"spaced", "joined", "compound", "hyphen", "suffix", "lower"},
              f"{code}: jumpStyle")
        validate_text(code, lang["name"], "language name")
        check(re.fullmatch(r"[a-z]{2,3}(?:-[A-Za-z]{2,4})?", code), f"Invalid language path: {code}")
        for key in ("genre", "description"):
            validate_text(code, lang["search"][key], f"search.{key}")
        for section in ("practice", "keymap", "palette"):
            labels = lang[section]
            check(labels.keys() == langs["en"][section].keys(), f"{code}: {section} keys")
            for key, text in labels.items():
                validate_text(code, text, f"{section}.{key}")
                check(not fields(text), f"{code}: {section}.{key} unexpected placeholders")
        messages = lang["messages"]
        if code != "ko":
            check(primary.keys() == messages.keys(), f"{code}: {primary.keys() ^ messages.keys()}")
        else:
            check(messages.keys() <= primary.keys(), f"ko: unknown overrides {messages.keys() - primary.keys()}")
        for key, text in messages.items():
            validate_text(code, text, key)
            check(text and fields(key) == fields(text), f"{code}: {key} placeholders")
    # The option order is independent of native spelling and filename order.
    markets = read("languages")
    check(langs.keys() == markets.keys(), "Missing language region metadata")
    ordered = sorted(langs, key=lambda code: markets[code]["country"])
    locations = {}
    for field in ("regions", "zones"):
        lookup = {}
        for code in ordered:
            for key in markets[code][field]:
                check(key not in lookup, f"Ambiguous locale for {key}")
                lookup[key] = code
        locations[field] = lookup
    return {code: langs[code] for code in ordered}, locations



def pack_languages(langs):
    # Preserve sparse Korean overrides. Other dictionaries were verified to have
    # identical keys, but their authored order need not match the English file.
    keys = list(langs["en"]["messages"])
    rows = {}
    for code, lang in langs.items():
        if code == "ko":
            rows[code] = lang
        else:
            rows[code] = {**lang, "messages": [lang["messages"][key] for key in keys]}
    return dict(messageKeys=keys, languages=rows)
