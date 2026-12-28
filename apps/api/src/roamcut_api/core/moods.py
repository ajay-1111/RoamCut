# RoamCut. Author: Ajay Reddy Gopu
"""How a film should feel: the way it is written, the way it is read aloud, and its music."""

from dataclasses import dataclass
from typing import Literal

from roamcut_api.core.beats import Style
from roamcut_api.core.looks import LookName


@dataclass(frozen=True)
class Mood:
    """One tone, from its words to its last note."""

    name: str
    # When to choose it, in words the director understands.
    suits: str
    # Direction for the writer, and then for the voice.
    write: str
    act: str
    # Who reads it best, in order, when the maker does not choose.
    people: tuple[str, ...]
    music: Style
    look: LookName
    # How fast it is read. 1 is ordinary speech.
    pace: float = 1.0


MOODS: dict[str, Mood] = {
    "bold_history": Mood(
        "Bold history",
        "true history, battles, disasters, empires, survival",
        "Short, heavy sentences. Give each date and number room to land. Build from what was "
        "at stake to what it cost.",
        "Read as a great documentary narrator: bold, deep and intense. Lean into dates and "
        "numbers, slow down before a reveal, and let each fact land.",
        ("Charon", "Orus", "Kore"), "epic", "documentary", 0.95,
    ),
    "news": Mood(
        "News desk",
        "news, scandals, court cases, politics, money, public controversy",
        "Report like a top news desk: what happened, who, when, where, why and how, in that "
        "order of importance. Say who claims each thing. Use “alleged” for anything not "
        "proven. Never judge, mock or guess at motives.",
        "Read as a senior television news reader: clear, serious, controlled and quick, with "
        "firm stress on names, dates and figures, and no emotion of your own.",
        ("Kore", "Orus", "Charon"), "news", "documentary", 1.06,
    ),
    "true_crime": Mood(
        "True crime",
        "crimes, trials, disappearances, investigations",
        "Go step by step and hold back the turn. Respect the victims: no gore, no jokes, and "
        "nothing about private people that the sources do not say.",
        "Read low, close and careful, as if in a quiet room. Leave small silences. Respectful, "
        "never excited.",
        ("Charon", "Kore", "Orus"), "mystery", "documentary", 0.93,
    ),
    "mystery": Mood(
        "Mystery",
        "legends, ghosts, unsolved questions, hidden places",
        "Open a question early and answer it late. Say what is legend and what is known.",
        "Read softly and slowly with rising suspense, almost a whisper before each reveal.",
        ("Charon", "Aoede", "Fenrir"), "mystery", "documentary", 0.92,
    ),
    "romance": Mood(
        "Romance",
        "love, weddings, couples, proposals, love stories, places for two",
        "Tender and simple. Speak of small moments, light, hands and waiting. Never sugary.",
        "Read tenderly and warmly, smiling, close to the microphone, soft and unhurried, as if "
        "to someone you love.",
        ("Aoede", "Leda", "Orus"), "tender", "romance", 0.92,
    ),
    "promotion": Mood(
        "Promotion",
        "shops, cafes, hotels, tours, products, services, launches",
        "Lead with what the viewer gets. Then exact, true details: what, where, when, how "
        "much, but only from the notes. End with one clear thing to do.",
        "Read as a warm, polished professional: friendly, confident and very clear, giving "
        "each detail its own moment and lifting the last line as an invitation.",
        ("Kore", "Puck", "Aoede"), "bright", "cinema", 1.0,
    ),
    "luxury": Mood(
        "Luxury",
        "high-end hotels, property, jewellery, fashion, fine dining",
        "Say less. Few adjectives, precise details, calm confidence.",
        "Read slowly, low and smooth, with elegant pauses and quiet confidence.",
        ("Orus", "Kore", "Aoede"), "tender", "cinema", 0.9,
    ),
    "comedy": Mood(
        "Comedy",
        "jokes, fails, pets, awkward moments, silly facts",
        "Set up, then twist. Punchline last. Kind, never cruel, and nobody's looks, race, "
        "faith or disability is the joke.",
        "Read playfully with perfect comic timing: lively, amused, a tiny pause before each "
        "punchline.",
        ("Puck", "Fenrir", "Leda"), "punchy", "funny", 1.07,
    ),
    "wonder": Mood(
        "Wonder",
        "science, space, nature, animals, inventions, how things work",
        "Make one big idea feel close. Compare sizes with everyday things. One idea at a time.",
        "Read with curiosity and quiet amazement, bright and clear, slowing for the big idea.",
        ("Zephyr", "Charon", "Aoede"), "hope", "science", 0.98,
    ),
    "adventure": Mood(
        "Adventure",
        "road trips, hikes, extreme sports, city breaks, travel days",
        "Fast and physical. Verbs first. Put the viewer in the seat.",
        "Read with energy and excitement, as if you have just arrived and cannot wait.",
        ("Fenrir", "Zephyr", "Puck"), "bright", "travel", 1.06,
    ),
    "calm": Mood(
        "Calm",
        "slow travel, beaches, sunsets, wellness, yoga, rain, sleep",
        "Long, easy sentences. Sounds, air and light. Nothing urgent.",
        "Read very gently and slowly, breathing between lines, like a guided meditation.",
        ("Aoede", "Leda", "Charon"), "calm", "romance", 0.88,
    ),
    "tribute": Mood(
        "Tribute",
        "remembrance, loss, veterans, farewells, anniversaries of tragedies",
        "Plain and dignified. Name what was given. No drama and no selling.",
        "Read with quiet dignity and warmth, slowly, leaving room for feeling.",
        ("Orus", "Aoede", "Charon"), "tender", "documentary", 0.88,
    ),
    "motivation": Mood(
        "Motivation",
        "fitness, study, business, comebacks, self-belief",
        "Speak to one person. Short lines that build. One honest hard truth, then a way up.",
        "Read with growing power, from calm to unstoppable, stressing the verbs.",
        ("Fenrir", "Kore", "Orus"), "epic", "cinema", 1.0,
    ),
    "delicious": Mood(
        "Delicious",
        "food, drinks, street food, recipes, restaurants",
        "Heat, crunch, colour and smell, but only what the notes or pictures show.",
        "Read slowly and richly, clearly enjoying every bite.",
        ("Leda", "Puck", "Aoede"), "bright", "travel", 0.98,
    ),
    "teacher": Mood(
        "Friendly teacher",
        "tips, how-to, guides, study notes, travel advice, money saving",
        "One step at a time. Say why each step matters. No jargon.",
        "Read as a patient, friendly teacher: clear, encouraging and easy to follow.",
        ("Zephyr", "Kore", "Puck"), "hope", "travel", 1.0,
    ),
    "celebration": Mood(
        "Celebration",
        "festivals, birthdays, Diwali, Christmas, Eid, parties, wins",
        "Joyful and generous. Name the people, food, light and music that the notes give.",
        "Read joyfully with a big smile, bright and bouncy.",
        ("Leda", "Puck", "Zephyr"), "festive", "travel", 1.05,
    ),
    "sport": Mood(
        "Match day",
        "sport, races, finals, records, fan films",
        "Present tense. Seconds matter. Scores and names exactly as the source has them.",
        "Read as a live commentator: urgent, rising with the action and exploding at the peak.",
        ("Fenrir", "Puck", "Kore"), "epic", "cinema", 1.12,
    ),
    "storytime": Mood(
        "Storytime",
        "children's stories, fables, family memories, animals with feelings",
        "Simple words, clear turns and a kind ending. Nothing frightening.",
        "Read as a loving storyteller at bedtime, with a different colour for each character.",
        ("Leda", "Charon", "Puck"), "hope", "romance", 0.94,
    ),
}  # fmt: skip
type MoodName = Literal[
    "bold_history", "news", "true_crime", "mystery", "romance", "promotion", "luxury", "comedy",
    "wonder", "adventure", "calm", "tribute", "motivation", "delicious", "teacher",
    "celebration", "sport", "storytime",
]  # fmt: skip
# How each type of film usually feels, unless someone chooses.
USUAL_MOOD: dict[str, MoodName] = {
    "history": "bold_history", "facts": "wonder", "story": "storytime", "promotion": "promotion",
    "guide": "teacher", "day": "adventure", "food": "delicious", "review": "teacher",
    "tips": "teacher", "legend": "mystery", "compare": "wonder", "event": "celebration",
}  # fmt: skip


def cast(voices: list[str], mood: Mood, family: str = "Chirp3-HD") -> list[str]:
    """Fill in voices left as "auto:en-GB" with whoever suits the mood, never the same twice."""
    taken = [voice.rsplit("-", 1)[-1] for voice in voices if not voice.startswith("auto:")]
    free = [name for name in mood.people if name not in taken]
    made = []
    for voice in voices:
        if voice.startswith("auto:"):
            language = voice.removeprefix("auto:")
            made.append(f"{language}-{family}-{free.pop(0) if free else mood.people[0]}")
        else:
            made.append(voice)
    return made
