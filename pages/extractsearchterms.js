import Head from 'next/head'
import styles from '@/styles/Home.module.css'
import { useState } from 'react'
import extractKeywords from '@/lib/extractSearchTerms.mjs'

export default function ExtractSearchTerms() {
  const [text, setText] = useState('')
  const [separatorType, setSeparatorType] = useState('newline')
  const [customSeparator, setCustomSeparator] = useState('')
  const [result, setResult] = useState(null)
  const [selectedTerms, setSelectedTerms] = useState(new Set())
  const [copyStatus, setCopyStatus] = useState('')

  const handleExtract = () => {
    const separator = separatorType === 'newline' ? '\n' : customSeparator
    setResult(extractKeywords(text, separator))
    setSelectedTerms(new Set())
    setCopyStatus('')
  }

  const toggleTerm = (key) => {
    setSelectedTerms((current) => {
      const next = new Set(current)
      if (next.has(key)) {
        next.delete(key)
      } else {
        next.add(key)
      }
      return next
    })
    setCopyStatus('')
  }

  const copySelectedTerms = async (asBoolean = false) => {
    const terms = [
      ...result.keywords.map(({ term }) => ({ term, key: `keyword:${term}`, isPhrase: false })),
      ...result.phrases.map(({ term }) => ({ term, key: `phrase:${term}`, isPhrase: true }))
    ]
      .filter(({ key }) => selectedTerms.has(key))
    const copiedText = asBoolean
      ? terms
        .map(({ term, isPhrase }) => isPhrase ? `"${term}"` : term)
        .join(' OR ')
      : terms.map(({ term }) => term).join('\n')

    try {
      await navigator.clipboard.writeText(copiedText)
      setCopyStatus(`Copied ${terms.length} ${terms.length === 1 ? 'term' : 'terms'}.`)
    } catch (error) {
      console.error('Unable to copy selected search terms:', error)
      setCopyStatus('Could not copy the selected terms. Check clipboard permissions and try again.')
    }
  }

  return (
    <>
      <Head>
        <title>Extract Search Terms</title>
        <meta name="description" content="Extract the most common keywords and phrases from text." />
        <link rel="icon" href="/favicon.ico" />
      </Head>
      <main>
        <h1 className={styles.title}>Extract Search Terms</h1>
        <h2 className={styles.description}>
          Paste text to find its most common keywords and phrases. Each entry is analyzed separately.
        </h2>
        
        <textarea
          aria-label="Text entries"
          placeholder={
            separatorType === 'newline'
              ? 'Paste one entry per line'
              : `Paste entries separated by ${customSeparator || 'your custom separator'}`
          }
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            setResult(null)
          }}
          rows={12}
          style={{
            display: 'block',
            boxSizing: 'border-box',
            width: '100%',
            padding: '1rem',
            fontSize: '1rem',
            border: '1px solid #888',
            borderRadius: '5px',
            resize: 'vertical'
          }}
        />
                <select
          id="entry-separator"
          value={separatorType}
          onChange={(event) => {
            setSeparatorType(event.target.value)
            setResult(null)
          }}
          style={{ marginBottom: 12, padding: 8 }}
        >
          <option value="newline">New line (default)</option>
          <option value="custom">Custom separator</option>
        </select>
        {separatorType === 'custom' && (
          <div style={{ width: '100%', marginBottom: 12 }}>
            <label htmlFor="custom-separator">
              Custom separator (exact text)
            </label>
            <input
              id="custom-separator"
              type="text"
              value={customSeparator}
              onChange={(event) => {
                setCustomSeparator(event.target.value)
                setResult(null)
              }}
              placeholder="For example: ---ENTRY---"
            />
          </div>
        )}

        <button
          onClick={handleExtract}
          disabled={!text.trim() || (separatorType === 'custom' && !customSeparator)}
          style={{ marginTop: 16 }}
        >
          Extract terms
        </button>
        {result && (
          <section aria-live="polite" style={{ marginTop: '1.5rem' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => copySelectedTerms()}
                disabled={selectedTerms.size === 0}
              >
                Copy
              </button>
              <button
                type="button"
                onClick={() => copySelectedTerms(true)}
                disabled={selectedTerms.size === 0}
              >
                Copy as Boolean
              </button>
            </div>
            {copyStatus && <p role="status">{copyStatus}</p>}
            <h2>Top Keywords:</h2>
            {result.keywords.length > 0 ? (
              <ul style={{ listStyle: 'none', padding: 0 }}>
                {result.keywords.map(({ term, count }) => {
                  const key = `keyword:${term}`
                  return (
                    <li key={key}>
                      <label>
                        <input
                          type="checkbox"
                          checked={selectedTerms.has(key)}
                          onChange={() => toggleTerm(key)}
                        />
                        <span style={{ fontFamily: 'monospace', marginLeft: 8 }}>
                          {term.padEnd(24, ' ')} {count}x
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p>No repeated keywords found.</p>
            )}
            <h2>Top Phrases:</h2>
            {result.phrases.length > 0 ? (
              <ul style={{ listStyle: 'none', padding: 0 }}>
                {result.phrases.map(({ term, count, wordCount }) => {
                  const key = `phrase:${term}`
                  return (
                    <li key={key}>
                      <label>
                        <input
                          type="checkbox"
                          checked={selectedTerms.has(key)}
                          onChange={() => toggleTerm(key)}
                        />
                        <span style={{ fontFamily: 'monospace', marginLeft: 8 }}>
                          {term} ({wordCount} {wordCount === 1 ? 'word' : 'words'}) {count}x
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p>No repeated phrases found.</p>
            )}
          </section>
        )}
      </main>
    </>
  )
}
