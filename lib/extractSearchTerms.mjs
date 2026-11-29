const stopWords = new Set([
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and',
  'are', 'as', 'at', 'be', 'because', 'been', 'before', 'being', 'below',
  'between', 'both', 'but', 'by', 'can', 'could', 'did', 'do', 'does', 'doing',
  'down', 'during', 'each', 'few', 'for', 'from', 'further', 'had', 'has', 'have',
  'having', 'he', 'her', 'here', 'hers', 'herself', 'him', 'himself', 'his',
  'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'itself', 'just', 'me',
  'more', 'most', 'my', 'myself', 'no', 'nor', 'not', 'of', 'off', 'on', 'once',
  'only', 'or', 'other', 'our', 'ours', 'ourselves', 'out', 'over', 'own', 'same',
  'she', 'should', 'so', 'some', 'such', 'than', 'that', 'the', 'their', 'theirs',
  'them', 'themselves', 'then', 'there', 'these', 'they', 'this', 'those',
  'through', 'to', 'too', 'under', 'until', 'up', 'very', 'was', 'we', 'were',
  'while', 'who', 'whom', 'why', 'will', 'with', 'you', 'your', 'yours',
  'yourself', 'yourselves'
])

function getTopItems(counts, limit) {
  return [...counts.values()]
    .filter(({ count }) => count > 1)
    .sort((a, b) => b.count - a.count || a.firstSeen - b.firstSeen)
    .slice(0, limit)
}

function getTopPhrases(counts, limit) {
  const phrases = [...counts.values()]
    .filter(({ count, wordCount }) => count > 1 && wordCount >= 2)
    .sort((a, b) => b.count - a.count || b.wordCount - a.wordCount || a.firstSeen - b.firstSeen)

  const nonRedundantPhrases = []
  phrases.forEach((phrase) => {
    const paddedPhrase = ` ${phrase.term} `
    const isCoveredByLongerPhrase = nonRedundantPhrases.some((longerPhrase) =>
      longerPhrase.count >= phrase.count &&
      ` ${longerPhrase.term} `.includes(paddedPhrase)
    )
    if (!isCoveredByLongerPhrase) nonRedundantPhrases.push(phrase)
  })

  return nonRedundantPhrases.slice(0, limit)
}

export default function extractKeywords(text, separator = '\n') {
  const keywordCounts = new Map()
  const phraseCounts = new Map()
  let firstSeen = 0

  const entries = text.toLowerCase().split((separator || '\n').toLowerCase())
  entries.forEach((line) => {
    const words = line.match(/[\p{L}\p{N}]+/gu) || []

    words.forEach((word) => {
      if (word.length < 2 || stopWords.has(word)) return

      const keyword = keywordCounts.get(word)
      if (keyword) {
        keyword.count++
      } else {
        keywordCounts.set(word, { term: word, count: 1, firstSeen })
      }
      firstSeen++
    })

    for (let start = 0; start < words.length; start++) {
      let meaningfulWords = 0
      let phrase = ''

      for (let end = start; end < words.length; end++) {
        const word = words[end]
        phrase = phrase ? `${phrase} ${word}` : word
        if (word.length >= 2 && !stopWords.has(word)) meaningfulWords++

        if (meaningfulWords >= 2 && word.length >= 2 && !stopWords.has(word)) {
          const existing = phraseCounts.get(phrase)
          if (existing) {
            existing.count++
          } else {
            phraseCounts.set(phrase, {
              term: phrase,
              count: 1,
              wordCount: end - start + 1,
              firstSeen
            })
          }
          firstSeen++
        }
      }
    }
  })

  return {
    keywords: getTopItems(keywordCounts, 15),
    phrases: getTopPhrases(phraseCounts, 15)
  }
}
