import Dashboard from "./components/CalendarCreation.tsx";
import ContactWidget from "./components/ContactWidget.tsx";

export default function App() {
  return (
    <div className="h-dvh overflow-hidden bg-bg text-fg">
      <Dashboard />
      {/* Floats over all content. */}
      <ContactWidget />
    </div>
  );
}
