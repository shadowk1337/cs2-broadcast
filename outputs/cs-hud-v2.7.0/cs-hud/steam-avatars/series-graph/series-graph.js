import SeriesGraph from '/hud/series-graph/series-graph.js?theme=fennec'
import { liveSeriesMapNumber } from '/hud/helpers/live-series-map.js'

export default {
	...SeriesGraph,
	computed: {
		...SeriesGraph.computed,
		matches() {
			const matches = SeriesGraph.computed.matches.call(this)
			const current = liveSeriesMapNumber(this)
			if (current === undefined) return matches
			return matches.map((match, index) => ({
				...match,
				isCurrentMatch: this.seriesMapNumbers[index] === current,
			}))
		},
	},
}
