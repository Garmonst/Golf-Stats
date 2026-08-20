import dynamic from "next/dynamic";
import Head from "next/head";

const GolfApp = dynamic(() => import("../components/GolfApp"), { ssr: false });

export default function Home() {
  return (
    <>
      <Head>
        <title>Golf Shot Tracker</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
        <meta name="theme-color" content="#123B27" />
      </Head>
      <div style={{ display: "flex", justifyContent: "center", background: "#0e1a13", minHeight: "100vh", padding: "0" }}>
        <div style={{ width: "100%", maxWidth: 480, height: "100vh" }}>
          <GolfApp />
        </div>
      </div>
    </>
  );
}
