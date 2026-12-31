import { cssColor } from '../lettering.ts'
import { mix, PALETTE } from '../palette.ts'

/** One mipmapped chalk sheet. Rotate the drawings between spots each Monday. */
export function drawChalk(week: number) {
  const sheet = document.createElement('canvas')
  sheet.width = sheet.height = 512
  const ctx = sheet.getContext('2d')
  if (!ctx) throw new Error('The driveway chalk needs a 2D canvas')
  const pink = cssColor(mix(PALETTE.canopyRose, PALETTE.trim, 0.35))
  const gold = cssColor(mix(PALETTE.bulbGold, PALETTE.trim, 0.24))
  const mint = cssColor(mix(PALETTE.bulbGreen, PALETTE.trim, 0.46))
  const sky = cssColor(mix(PALETTE.wordBlue, PALETTE.trim, 0.54))
  const cream = cssColor(PALETTE.fence)
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.lineWidth = 7
  function stroke(c: CanvasRenderingContext2D, color: string, path: string) {
    c.strokeStyle = color
    c.stroke(new Path2D(path))
  }
  const positions = [[111,116],[315,103],[135,300],[321,281],[402,420]] as const
  positions.forEach(([x,y], i) => {
    ctx.save()
    ctx.translate(x,y)
    ctx.rotate((i % 2 ? 0.1 : -0.13) - 0.32)
    if (i === 4) ctx.scale(0.75,0.75)
    switch ((i + week) % 5) {
      case 0:
        stroke(ctx, gold, 'M-39 1 C-42 -51 38 -55 40 -3 C44 46 -32 56 -39 1 Z')
        for (let ray = 0; ray < 10; ray++) {
          ctx.rotate(Math.PI / 5)
          stroke(ctx, gold, ray % 2 ? 'M0 51 L3 74' : 'M0 52 L-2 65')
        }
        stroke(ctx, cream, 'M-17 9 Q0 29 17 8 M-12 -7 l0 -3 M13 -6 l0 -4')
        break
      case 1:
        ;[pink,gold,mint,sky].forEach((color,k) => {
          const r = 76 - k * 12
          stroke(ctx,color,`M${-r} 23 Q${-r+3} ${23-r} 2 ${23-r} Q${r} ${23-r} ${r} 23`)
        })
        stroke(ctx,cream,'M-86 26 q6 -15 17 -6 q15 -10 22 3 q15 -4 18 8 l-55 0 Z M30 29 q9 -20 23 -9 q17 -13 25 1 l8 10 Z')
        break
      case 2:
        stroke(ctx,mint,'M0 -8 Q-6 37 5 72 M2 54 Q-32 54 -39 25 Q-9 23 2 54 M1 41 Q23 10 44 17 Q35 41 1 41')
        ctx.translate(0,-25)
        for (let j=0;j<6;j++) {
          ctx.rotate(Math.PI / 3)
          stroke(ctx,pink,'M-7 -15 C-36 -58 35 -61 8 -14')
        }
        stroke(ctx,gold,'M-13 0 a13 13 0 1 1 26 0 a13 13 0 1 1 -26 0')
        break
      case 3:
        stroke(ctx,cream,'M-19 75 l40 0 -2 -38 -39 0 Z M-40 37 l79 0 1 -39 -81 1 Z M0 36 L-2 -1 M-20 -1 l1 -38 39 1 -1 36 M-39 -39 l79 1 -2 -37 -77 -2 Z M1 -39 L0 -75')
        stroke(ctx,gold,'M-4 51 l5 -4 0 18 M-24 13 q9 -9 12 1 l-12 10 13 0')
        stroke(ctx,sky,'M14 10 q18 -2 5 8 q15 7 -4 9')
        break
      case 4:
        stroke(ctx,cream,'M-51 -9 l3 66 100 -2 -4 -67 M-13 55 l1 -36 26 0 1 36')
        stroke(ctx,pink,'M-68 -3 L-1 -62 66 -5 Z')
        stroke(ctx,sky,'M-38 10 h15 v16 h-15 Z M24 9 h15 v16 h-15 Z')
        break
    }
    ctx.restore()
  })
  return sheet
}
