import { Desk } from "../src/ui/desk.tsx";
import { localDemoSecret } from "./local-demo.ts";
import "./desk.css";

export default function Home() {
  return <main>
    <header className="masthead">
      <p>Little Oaks Preschool</p>
      <h1>AI Front Desk</h1>
    </header>
    <Desk profilePicker={Boolean(localDemoSecret())} />
  </main>;
}
