# Helper to format fetched data - run after manual/browser collection
import json, sys

EXTRACTOR_SLUGS = [
    "reverse-grip-pull-down",
    "single-leg-leg-press",
    "leg-press-calf-raise",
    "front-plate-raise",
    "shotgun-row",
    "goblet-squat",
    "hyperextension",
    "back-extensions",
    "glute-bridge",
    "hip-thrust",
    "ab-crunch",
    "hammerstrength-incline-chest-press",
    "machine-row",
    "bicycle-crunch",
]

if __name__ == "__main__":
    print(json.dumps(EXTRACTOR_SLUGS, indent=2))
