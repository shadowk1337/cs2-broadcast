import { rosterAvatars } from '/hud/img/steam-avatars/roster.js'

export default {
	props: ['player'],

	data() {
		return { failed: false }
	},

	computed: {
		initials() {
			return Array.from(this.player?.name?.trim() || '·').slice(0, 2).join('').toUpperCase()
		},

		photo() {
			const id = this.player?.steam64Id
			return rosterAvatars.has(id) ? `/hud/img/steam-avatars/${id}.jpg` : null
		},
	},
}
