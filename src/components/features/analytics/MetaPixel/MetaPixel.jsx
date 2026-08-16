import Script from "next/script";

const PIXEL_ID = "1111146234549821";

/**
 * Meta Pixel, gated on Global Privacy Control.
 *
 * The pixel is "sharing" personal information for cross-context behavioral
 * advertising, which is the exact category CPRA (and Colorado, and Connecticut)
 * let a reader opt out of. GPC is how that opt-out arrives: a browser or
 * extension setting that says no once, for every site. Those laws treat it as a
 * binding request, not a preference we may weigh, and our privacy notice says so
 * in as many words.
 *
 * So the guard wraps the LOADER, not the events. Guarding only fbq('track')
 * would still fetch fbevents.js and hand Meta the reader's IP and referring URL
 * before we got around to noticing they had opted out. With the signal set,
 * nothing leaves the page at all.
 *
 * There is no <noscript> fallback pixel any more. The standard Meta install ships
 * one and it used to sit here, but it fires from markup: it cannot read the
 * signal, so it would track precisely the readers we promise not to. It only
 * ever reached visitors with JavaScript off, who cannot use the product anyway,
 * so keeping the promise costs nothing.
 */
export default function MetaPixel() {
  return (
    <Script
      id="facebook-pixel"
      strategy="afterInteractive"
      dangerouslySetInnerHTML={{
        __html: `
          if (!navigator.globalPrivacyControl) {
            !function(f,b,e,v,n,t,s)
            {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
            n.callMethod.apply(n,arguments):n.queue.push(arguments)};
            if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
            n.queue=[];t=b.createElement(e);t.async=!0;
            t.src=v;s=b.getElementsByTagName(e)[0];
            s.parentNode.insertBefore(t,s)}(window, document,'script',
            'https://connect.facebook.net/en_US/fbevents.js');
            fbq('init', '${PIXEL_ID}');
            fbq('track', 'PageView');
          }
        `,
      }}
    />
  );
}
