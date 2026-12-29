import CurrentMap from '/hud/top-bar/center/current-map/current-map.js?theme=fennec'
import { liveSeriesMapNumber } from '/hud/helpers/live-series-map.js'

export default {
	...CurrentMap,
	computed: {
		...CurrentMap.computed,
		currentMapNumber() {
			return liveSeriesMapNumber(this) ?? CurrentMap.computed.currentMapNumber.call(this)
		},
	},
}
