export function liveSeriesMapNumber(hud) {
	const mapName = hud.$map?.sanitizedName
	if (!mapName) return undefined
	return hud.seriesMapNumbers.find(number => hud.$opts[`series.maps.${number}.name`] === mapName)
}
