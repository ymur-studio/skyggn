// The pane's picture as the drawn tree holds it, for every test that reads it. On a pane drawn in
// layers, the three Svgs found by the keys of the Boxes that hold them (an Svg's own key is not
// kept in the drawn tree), each Box holding that one Svg alone; on the phone and in the editor the
// one Svg in its keyed Box; on a pane drawn as one Svg with no keyed Box, that Svg by its alt.
// `joined` is the whole picture as one Svg source, whichever way it was drawn.
import { HOLOGRAM_ALT, joinLayers } from '../mod/hooks/register'

export type PaneLayers = { floor?: string; picture: string; hover?: string; joined: string; boxes: string[] }

export const LAYER_BOXES = ['holo-box-floor', 'holo-box-picture', 'holo-box-hover'] as const
export const JOINED_BOX = 'holo-box-joined'

type El = { type?: string; props?: Record<string, unknown>; children?: unknown[] }

const isEl = (node: unknown): node is El => !!node && typeof node === 'object' && !Array.isArray(node)
const everyEl = (node: unknown): El[] => (Array.isArray(node) ? node.flatMap(everyEl) : isEl(node) ? [node, ...everyEl(node.children ?? [])] : [])
const keyOf = (el: El) => (el.props?.key === undefined ? '' : String(el.props.key))

// The source of the one Svg a keyed Box holds. A Box with any other child, or more than one, fails.
function onlySvg(box: El, key: string): string {
  const kids = (box.children ?? []).filter(kid => kid !== null && kid !== undefined && kid !== false && kid !== '')
  const svg = kids[0]
  if (kids.length !== 1 || !isEl(svg) || svg.type !== 'Svg') {
    throw new Error(`the Box keyed ${key} holds ${kids.length} children (${kids.map(kid => (isEl(kid) ? kid.type : typeof kid)).join(', ')}): a picture's Box holds one Svg and nothing else`)
  }
  return String(svg.props?.source ?? '')
}

// The pane's picture. With `layered: true` it fails unless the three layers stand, each in its
// keyed Box: a pane that draws one Svg cannot pass for a layered one.
export async function paneLayers(ui: any, opts: { layered?: boolean } = {}): Promise<PaneLayers> {
  const all = everyEl(await ui.drawn())
  const boxes = all.map(keyOf).filter(key => key.startsWith('holo-'))
  const byKey = (key: string) => all.filter(el => keyOf(el) === key)
  const found = LAYER_BOXES.map(byKey)
  if (found.some(hits => hits.length > 0)) {
    const [floor, picture, hover] = found.map((hits, k) => {
      const key = LAYER_BOXES[k] ?? ''
      if (hits.length !== 1) throw new Error(`${hits.length} Boxes keyed ${key}: each layer stands once`)
      return onlySvg(hits[0] as El, key)
    }) as [string, string, string]
    return { floor, picture, hover, joined: joinLayers({ floor, picture, hover }), boxes }
  }
  if (opts.layered) throw new Error(`the pane's picture is not in layers: no Box keyed ${LAYER_BOXES.join(', ')} (the keys drawn: ${boxes.join(', ') || 'none'})`)
  const joinedBoxes = byKey(JOINED_BOX)
  if (joinedBoxes.length > 1) throw new Error(`${joinedBoxes.length} Boxes keyed ${JOINED_BOX}`)
  if (joinedBoxes[0]) {
    const one = onlySvg(joinedBoxes[0], JOINED_BOX)
    return { picture: one, joined: one, boxes }
  }
  const svgs = all.filter(el => el.type === 'Svg' && el.props?.alt === HOLOGRAM_ALT)
  if (svgs.length > 1) throw new Error(`${svgs.length} Svgs carry the hologram's alt`)
  const one = String(svgs[0]?.props?.source ?? '')
  return { picture: one, joined: one, boxes }
}
