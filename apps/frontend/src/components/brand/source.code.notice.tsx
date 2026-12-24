import { BRAND_SOURCE_URL } from '@gitroom/helpers/utils/brand';

// The AGPL-3.0 offer of the source to everyone who uses the app over a network
export const SourceCodeNotice = () => (
  <div className="mt-[12px] text-[12px] opacity-70">
    <a
      href={BRAND_SOURCE_URL}
      target="_blank"
      rel="noreferrer"
      className="underline"
    >
      Source code
    </a>
    <div>Based on Postiz, AGPL-3.0</div>
  </div>
);
