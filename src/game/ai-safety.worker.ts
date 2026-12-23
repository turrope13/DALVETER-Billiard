import { runSafetyRequest, type SafetyReply } from "./ai-safety-protocol.ts";
const scope = self as unknown as {
  addEventListener(type: "message", listener: (event: MessageEvent<unknown>) => void): void;
  postMessage(message: SafetyReply): void;
};
scope.addEventListener("message", event => {
  const reply = runSafetyRequest(event.data);
  if (reply) scope.postMessage(reply);
});
