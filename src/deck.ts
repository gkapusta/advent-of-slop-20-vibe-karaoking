/** Whatever is playing the song: a YouTube video or a file. */
export interface Deck {
  kind: 'youtube' | 'file';
  /** Position in seconds. */
  time(): number;
  /** Length in seconds, 0 while unknown. */
  duration(): number;
  playing(): boolean;
  play(): void;
  pause(): void;
  stop(): void;
}
