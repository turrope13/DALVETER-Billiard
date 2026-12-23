import { runSafetyRequest, type SafetyReply } from "./ai-safety-protocol.ts";
import { runEightGuardRequest } from "./ai-eight-guard.ts";
import type { EightGuardReply } from "./ai-eight-guard-protocol.ts";
const scope = self as unknown as {
  addEventListener(type: "message", listener: (event: MessageEvent<unknown>) => void): void;
  postMessage(message: SafetyReply | EightGuardReply): void;
};
scope.addEventListener("message", event => {
  const reply = runSafetyRequest(event.data) ?? runEightGuardRequest(event.data);
  if (reply) scope.postMessage(reply);
});
