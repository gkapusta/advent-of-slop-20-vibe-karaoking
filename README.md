# Midnight Karaoke 真夜中カラオケ

Day 20 of [Advent of AI Slop](https://advent-of-slop.quesma.com): "Vibe karaoking".

**Live:** https://gkapusta.github.io/advent-of-slop-20-vibe-karaoking/

A karaoke room above a city at night. The television plays a song and shows its lyrics the way a karaoke machine
does: two rows, the line being sung and the one after it, coloured in as the song goes.

## Using it

- Paste a YouTube link and press 予約 (Request), or pick one of the five songs in the songbook.
- ファイル (File) opens an audio or video file from your computer. Dropping a file on the page does the same. The file
  stays in the browser.
- ガイドボーカル (Guide vocal) works for files. At the left end the lead voice is turned down as far as it goes, at the
  right end the recording plays as it is.
- 歌詞 ◀ and 歌詞 ▶ move the lyrics a quarter of a second earlier or later.
- If the lyrics are missing or belong to another song, type artist and title in the field next to 歌詞 (Lyrics) and
  press it.
- マイク (Mic) turns the microphone on, with echo. Use headphones. If the microphone is on when a song ends, the screen
  shows a score.
- Space pauses and resumes.

## What it does and what it does not

- **Lyrics** come from [LRCLIB](https://lrclib.net) at the moment a song is requested. None are stored in this
  repository. The page asks for the title of the video or the name of the file, and takes the record whose length is
  closest to the recording.
- **Timing.** Where LRCLIB has a time for every word, the colour follows the words. Where it has a time for every
  line only, the colour is spread over the line by the length of its words. That is an estimate.
- A video that is cut differently from the album track runs out of step. The timing keys fix a constant shift, not a
  different cut.
- **YouTube.** A page cannot reach the sound of an embedded YouTube video, so the voice stays in. The lyrics are shown
  under the picture, not over it, because YouTube does not allow anything laid over its player.
- **Files.** The voice is reduced by subtracting the right channel from the left, which removes what sits in the
  middle of a stereo recording. Bass below 170 Hz is put back. Instruments in the middle go quieter too. A recording
  with the same sound in both channels has nothing to subtract: the page notices and plays it unchanged.
- **Score.** The share of the sung time in which the microphone heard something louder than the room. Four fifths of
  the time gives 100 points. It does not listen to pitch.

Not tested: a real microphone, a real phone, Safari, Firefox. Whether the lyrics are in step with the songbook videos
was checked by the length of the recordings, not by ear.

## Sources

- Lyrics and their timings: [LRCLIB](https://lrclib.net), `GET /api/search`.
- Video playback: the YouTube IFrame Player API. Video titles: YouTube oEmbed.
- The songbook links to five videos on YouTube. They are embedded, not copied:
  [More Than This](https://www.youtube.com/watch?v=OSvQGCbJcns),
  [Brass in Pocket](https://www.youtube.com/watch?v=0H6re3PCP3E),
  [(What's So Funny 'Bout) Peace, Love and Understanding](https://www.youtube.com/watch?v=YZwHiLSB2d0),
  [プラスティック・ラブ](https://www.youtube.com/watch?v=T_lC2O1oIew),
  [真夜中のドア〜stay with me](https://www.youtube.com/watch?v=6xh82wErjQw).
- Fonts: M PLUS Rounded 1c and Dela Gothic One, both SIL Open Font License 1.1, through Fontsource.
- [yaml](https://github.com/eemeli/yaml) (ISC) reads the lyrics files.
- The city, the sunset and the mirror ball lights are drawn in code.

## How it was made

- Model: Claude Fable 5.2
- Agent: Claude Code
- Tokens used: not recorded

## Development

```sh
pnpm install
pnpm dev      # http://localhost:5173/
pnpm build
```
