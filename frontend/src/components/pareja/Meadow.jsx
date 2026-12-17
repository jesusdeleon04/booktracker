/** El prado bajo el roble, al atardecer: el paisaje de fondo de todo el universo de dos; velado donde hay que leer. */
export default function Meadow({ veiled }) {
  return (
    <div className={`pareja-sky${veiled ? ' is-veiled' : ''}`} aria-hidden="true">
      <img src="/eros/escena.webp" alt="" width="1344" height="756" />
      <div className="pareja-veil" />
      <div className="pareja-glowline" />
    </div>
  )
}
