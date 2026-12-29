/** What the tracker and the server call an enemy. The place in the list only counts when several share a name. */
export const enemyId = (name: string, index: number, all: string[]): string =>
  `enemy-${name}-${all.filter((n) => n === name).length > 1 ? index : 0}`
