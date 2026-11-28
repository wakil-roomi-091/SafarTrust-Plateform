export default function BrandLogo({ size = 32 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M16 2L4 7.2V15.4C4 22.85 9.12 29.75 16 31.4C22.88 29.75 28 22.85 28 15.4V7.2L16 2Z"
        fill="#123C35"
      />
      <path
        d="M9.5 21.5L14.2 13.5L17.4 18.2L19.8 14.8L22.8 21.5H9.5Z"
        fill="#F8F7F2"
      />
      <circle cx="21" cy="10.5" r="2" fill="#C7A66A" />
    </svg>
  );
}
