import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSnakeGame, type SnakeState } from '../app/utils/games/snake'

describe('snake', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('ends as a win when the snake fills the board, instead of looking for food forever', () => {
    vi.useFakeTimers()
    vi.stubGlobal('window', { innerWidth: 320 }) // the 16-wide phone board
    let state: SnakeState | undefined
    let ended: string[] | undefined
    const game = createSnakeGame(
      { onFrame: () => {}, onEnd: (lines) => (ended = lines) },
      (next) => (state = next)
    )
    // walk one closed loop over every cell: down the left column, then back up
    // in rows that leave that column free
    const loop = () => {
      const { x, y } = state!.snake[0]!
      const last = state!.height - 2
      const right = state!.width - 2
      if (x === 1) return y === last ? 'd' : 's'
      const goingRight = (last - y) % 2 === 0
      if (goingRight) return x === right ? 'w' : 'd'
      if (y === 1) return 'a'
      return x === 2 ? 'w' : 'a'
    }
    for (let i = 0; i < 40_000 && !ended; i++) {
      game.onKey(loop())
      vi.advanceTimersByTime(130)
    }
    expect(ended?.[0]).toContain('board full')
    expect(state!.snake).toHaveLength((state!.width - 2) * (state!.height - 2))
  })
})
