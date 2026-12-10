import { Desk } from "../src/ui/desk.tsx";
import { localDemoSecret } from "./local-demo.ts";
import "./desk.css";

export default function Home() {
  return <main>
    <Desk profilePicker={Boolean(localDemoSecret())} />
  </main>;
}
