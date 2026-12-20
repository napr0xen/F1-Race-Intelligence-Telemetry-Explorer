export interface Meta { laps_available: boolean; telemetry_available: boolean; message: string | null }
export interface Event { round: number; name: string; country: string; location: string; date: string | null; cached: boolean }
export interface Session { code: string; name: string; date: string | null }
export interface Result {
  position: number | null; classified_position: string | null; driver: string; name: string; team: string
  team_color: string | null; grid: number | null; status: string | null; points: number | null; best_lap: number | null
}
export interface Overview {
  meta: Meta
  event: {
    name: string; circuit: string | null; country: string; date: string | null; total_laps: number | null
    winner: string | null; classified_drivers: number; fastest_lap: { driver: string; time: number; lap: number } | null
  }
  classification: Result[]
}
export interface Driver {
  code: string; number: string; name: string; team: string; team_color: string | null; position: number | null
  grid: number | null; status: string | null; laps_completed: number; best_lap: number | null; avg_lap: number | null
}
export interface Drivers { meta: Meta; teams: { name: string; color: string | null }[]; drivers: Driver[] }
export interface Lap {
  driver: string; team: string; lap: number; time: number | null; s1: number | null; s2: number | null; s3: number | null
  position: number | null; compound: string | null; tyre_life: number | null; stint: number | null
  pit_in: boolean; pit_out: boolean; valid: boolean
}
export interface Laps { meta: Meta; laps: Lap[] }
export interface Telemetry {
  driver: string; lap: number; lap_time: number | null
  samples: { distance: number[]; speed: (number | null)[]; throttle: (number | null)[]; brake: (0 | 1 | null)[]; gear: (number | null)[] }
}
export interface Compare {
  meta: Meta
  drivers: {
    code: string; name: string; team: string; team_color: string | null; best_lap: number | null; avg_lap: number | null
    best_s1: number | null; best_s2: number | null; best_s3: number | null
    stints: { stint: number; compound: string | null; start_lap: number; end_lap: number }[]
  }[]
  lap: number | null
  telemetry: Telemetry[]
  unavailable: { code: string; reason: string }[]
}
