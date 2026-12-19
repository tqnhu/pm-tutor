import { Title } from "../components/ui";
export default function Soon({ name, note }: { name: string; note: string }) {
  return <><Title title={name} sub="Designed, not built yet." /><div className="sheet"><p style={{ margin: 0 }}>{note}</p></div></>;
}
