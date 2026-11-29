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
    .sort((a, b) => {
      const aMeaningfulWords = getMeaningfulWords(a.term).length
      const bMeaningfulWords = getMeaningfulWords(b.term).length
      return b.count - a.count ||
        bMeaningfulWords - aMeaningfulWords ||
        a.firstSeen - b.firstSeen
    })

  const nonRedundantPhrases = []
  phrases.forEach((phrase) => {
    const phraseWords = getMeaningfulWords(phrase.term)
    const isRedundant = nonRedundantPhrases.some((selectedPhrase) => {
      if (selectedPhrase.count < phrase.count) return false

      const selectedWords = getMeaningfulWords(selectedPhrase.term)
      return isContiguousSubphrase(selectedWords, phraseWords) ||
        isContiguousSubphrase(phraseWords, selectedWords)
    })
    if (!isRedundant) nonRedundantPhrases.push(phrase)
  })

  return nonRedundantPhrases.slice(0, limit)
}

function getMeaningfulWords(phrase) {
  return phrase.split(' ').filter((word) => !stopWords.has(word))
}

function isContiguousSubphrase(words, phraseWords) {
  return phraseWords.some((_, index) =>
    words.every((word, wordIndex) => phraseWords[index + wordIndex] === word)
  )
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
      if (words[start].length < 2 || stopWords.has(words[start])) continue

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
