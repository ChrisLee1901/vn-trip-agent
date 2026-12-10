export const DAY_START = 420; // 07:00
export const DAY_END = 1320; // 22:00
export const SCHEDULE_START = 480; // 08:00
export const LEG_DEPART = 420; // 07:00
export const LEG_BUFFER_MIN = 30;
export const LATEST_ARRIVAL = 1080; // 18:00

export const toMin = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Throw ngoài [0, 1440): không bao giờ sinh "37:30" hay quay vòng. */
export const fromMin = (m: number): string => {
  if (!Number.isInteger(m) || m < 0 || m >= 1440) throw new Error(`minutes out of range: ${m}`);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

export const ceil15 = (m: number): number => Math.ceil(m / 15) * 15;

const utc = (date: string) => Date.parse(`${date}T00:00:00Z`);

export const addDays = (date: string, n: number): string =>
  new Date(utc(date) + n * 86_400_000).toISOString().slice(0, 10);

/** 0 = CN. */
export const weekdayOf = (date: string): number => new Date(utc(date)).getUTCDay();

/** Ngày theo UTC+7. */
export const todayVn = (now = new Date()): string =>
  new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
