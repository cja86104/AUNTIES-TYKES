/**
 * Packs the finished Yard into src/world/yard.bin, the one file visitors
 * download (reader and format: src/world/yardFile.ts). Run it after changing
 * anything it is made from, then commit the result:
 *
 *   npm run yard:bake
 *
 * It is made from the drawn yard (src/world/scenes/yard.ts) with the Blender
 * layers in src/world/art/ put in place of the parts they replace
 * (src/world/art/entrance.ts). None of that is in the site's own code.
 * tests/worldYardFile.test.ts fails while yard.bin is out of date.
 */
import { writeFileSync } from 'node:fs'
import { bakeYard } from './yardBake.ts'

const { file, plain, vertices } = bakeYard()
writeFileSync('src/world/yard.bin', file)
console.log(`src/world/yard.bin: ${vertices} vertices, ${(file.length / 1000).toFixed(1)} kB to download, ${(plain.length / 1000).toFixed(1)} kB unpacked`)
