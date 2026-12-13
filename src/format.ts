// Date texts in local time, written out by hand so no date library is needed.

function two(value: number): string {
	return String(value).padStart(2, "0");
}

function day(date: Date): string {
	return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** `YYYY-MM-DD HH:mm:ss`, the date in the commit message. */
export function formatDate(date: Date): string {
	return `${day(date)} ${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;
}

/** `HH:mm` for a moment on the same day as `now`, otherwise `YYYY-MM-DD HH:mm`. */
export function formatClock(date: Date, now: Date): string {
	const clock = `${two(date.getHours())}:${two(date.getMinutes())}`;
	return day(date) === day(now) ? clock : `${day(date)} ${clock}`;
}

export function commitMessage(date: Date): string {
	return `vault backup: ${formatDate(date)}`;
}
