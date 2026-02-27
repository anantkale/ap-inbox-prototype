"use client";

import { useState } from "react";
import styles from "./page.module.css";

export default function Home() {
  const [count, setCount] = useState(0);

  return (
    <div className={styles.page}>
      <main className={styles.main}>
        <h1>Counter App</h1>
        <button
          className={styles.primary}
          type="button"
          onClick={() => setCount((current) => current + 1)}
        >
          Count: {count}
        </button>
      </main>
    </div>
  );
}
