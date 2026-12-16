export type {
  Decision,
  Gate,
  Lane,
  LeadEvent,
  LeadOpsState,
  Slice,
  SliceAudit,
} from "../server/state.js";

export type StateResponse = {
  state: import("../server/state.js").LeadOpsState;
};
