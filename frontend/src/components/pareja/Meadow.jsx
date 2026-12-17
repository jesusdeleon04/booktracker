/** El olivar al atardecer: el paisaje de fondo de todo el universo de dos; velado donde hay que leer. */
export default function Meadow({ veiled }) {
  return (
    <div className={`pareja-sky${veiled ? ' is-veiled' : ''}`} aria-hidden="true">
      <img src="/tertulia/olivar.webp" alt="" width="1590" height="1312" />
      <div className="pareja-veil" />
      <div className="pareja-glowline" />
    </div>
  )
}
