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
export interface ModelInfo {
  available: boolean; message: string | null; model_type: string | null; version: string | null; trained_at: string | null
  val_mae: number | null; val_rmse: number | null; test_mae: number | null; test_rmse: number | null; test_r2: number | null
  train_events: number | null; val_events: number | null; test_events: number | null
  reference_test_mae?: number | null
  forecast_mae?: number | null; forecast_reference_mae?: number | null
}
export interface TyreLap {
  lap: number; tyre_age: number | null; time: number | null; excluded: string | null
  observed_penalty: number | null; predicted_time: number | null; predicted_penalty: number | null
}
export interface TyreStint {
  driver: string; team: string; team_color: string | null; stint: number; compound: string | null; fresh: boolean | null
  start_lap: number; end_lap: number; start_age: number | null; end_age: number | null; valid_laps: number
  avg_lap: number | null; best_lap: number | null; observed_slope: number | null; est_rate: number | null
  est_penalty: number | null; supported: boolean; laps: TyreLap[]
}
export interface TyreMeta { message: string | null; in_training: boolean }
export interface TyreAnalysis { meta: TyreMeta; model: ModelInfo; stints: TyreStint[]; curves: { compound: string; age: number[]; penalty: number[] }[] }
export interface TyrePredictions {
  model: ModelInfo; driver: string; stint: number; compound: string; from_lap: number; current_age: number; rate: number; cumulative_penalty: number
  predictions: { lap: number; tyre_age: number; predicted_time: number; penalty: number; lower: number | null; upper: number | null; actual_time: number | null; extrapolated: boolean }[]
  warnings: string[]
}
export interface TyreComparison {
  meta: TyreMeta; model: ModelInfo
  drivers: { code: string; name: string; team: string; team_color: string | null; stints: TyreStint[] }[]
  unavailable: { code: string; reason: string }[]
}
