import { Desk } from "../src/ui/desk.tsx";
import "./desk.css";

export default function Home() {
  return <main>
    <header className="masthead">
      <p>Little Oaks Preschool</p>
      <h1>AI Front Desk</h1>
    </header>
    <Desk />
  </main>;
}
