/**
 * The little bit of state the page and the stage share. It has no 3D imports,
 * so the page can load and show itself before the 3D engine arrives.
 */
export type SceneId = 1 | 2 | 3 | 4 | 5 | 6;

export interface Actions {
  open?: () => void;
  give?: () => void;
  cut?: () => void;
  poke?: () => void;
}

/** What a tap does right now. Set by whichever scene is playing. */
export const story = { actions: {} as Actions };
