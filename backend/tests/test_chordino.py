import pytest

from app.analysis.chordino import chordino_segments
from app.media import MediaError


def test_vamp_change_times_cover_track_and_keep_unknown_confidence():
    stream = '"take.mp3",0.125,"Ebm6"\n,0.250,"Ebm6"\n,1.3,"G7/B"\n,2.0,"N"\n'
    assert chordino_segments(stream, 2.0) == [
        {"name": name, "start": start, "end": end, "confidence": None, "uncertain": False}
        for name, start, end in [("N", 0, 0.125), ("Ebm6", 0.125, 1.3), ("G7/B", 1.3, 2)]
    ]
    with pytest.raises(MediaError, match="no results"):
        chordino_segments("", 2.0)
