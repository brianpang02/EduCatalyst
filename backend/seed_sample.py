# ruff: noqa: E501
"""Adds a sample IS4401 course to your own database, so the app has something to show.

Run from the repository root, with the database running:
    uv run --no-sync --env-file .env python -m backend.seed_sample            adds or refreshes it
    uv run --no-sync --env-file .env python -m backend.seed_sample --remove   removes it

This needs no OpenAI key and spends no credits. It only touches the sample course and its sample
students, so running it again resets the sample course and leaves everything else alone. Log in as
instructor@educatalyst.local with the password educatalyst.

Students, answers and notes are made up. Questions are written from the IS4401 slides. The saved
reports in seed_sample_reports.json are real AI output for this data. To remake them, which spends
credits, run with --generate-reports on an empty database that no backend is using.
"""
import json
import os
import random
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import NAMESPACE_URL, uuid4, uuid5

from psycopg.types.json import Jsonb

from backend.src import auth, class_insights
from backend.src.class_insights import Report
from backend.src.store import Store

COURSE_CODE = "IS4401"
COURSE_NAME = "Generative AI and Business Applications"
COURSE_TERM = "AY2026/27 / Semester 1"
DESCRIPTION = "Sample data for demonstrating EduCatalyst. Students, answers and notes are made up."
INSTRUCTOR_EMAIL = "instructor@educatalyst.local"
STUDENT_PASSWORD = "password123"
STUDENT_DOMAIN = "demo.educatalyst.local"
REPORTS_FILE = Path(__file__).with_name("seed_sample_reports.json")
REPORT_WEEKS = (1, 2, 3)

NAMES = [
    "Aisha Rahman", "Benjamin Tan", "Chloe Lim", "Daniel Ong", "Elena Petrova", "Farhan Ismail",
    "Grace Ng", "Hannah Goh", "Isaac Chua", "Jia Wei Lee", "Kavya Menon", "Lucas Wong",
    "Mei Ling Teo", "Nikhil Sharma", "Olivia Koh", "Priya Nair", "Qi Hao Sim", "Rachel Yeo",
    "Samuel Foo", "Tanvi Iyer", "Umar Hakim", "Valerie Seah", "Wen Jie Pang", "Xin Yi Ho",
    "Yusuf Aziz", "Zoe Quek", "Adrian Loh", "Bella Kwok", "Caleb Sng", "Divya Pillai",
]


def source(source_id, filename, page, text):
    return {"id": source_id, "filename": filename, "text": text, "run_id": "sample",
            "references": [{"unit_id": f"page-{page:04d}", "locator": {"page": page, "page_label": str(page)}}]}


def q(concept, prompt, options, correct, tally, explanation, source_id, high=(), kind="mcq"):
    """tally maps a wrong selection to how many students chose it; everyone else is right.

    high lists wrong selections that students mostly chose with high confidence.
    """
    return {"concept": concept, "prompt": prompt, "options": options, "correct": correct,
            "tally": tally, "explanation": explanation, "source": source_id, "high": high, "kind": kind}


# Week 1: Language models. A strong week where little should stand out.
WEEK1_SOURCES = [
    source("w1s1", "Lecture1.pdf", 11, "Language models assign a probability to a piece of text. "
           "Applications: speech recognition, machine translation, autocomplete."),
    source("w1s2", "Lecture1.pdf", 14, "We use Markov Assumption to simplify it. An n-gram model "
           "assumes each word depends only on the last n-1 words."),
    source("w1s3", "Lecture1.pdf", 19, "Sparsity: many valid n-grams never appear in the training "
           "corpus, and they receive zero probability. P(green|am) = 0 in the training set, but "
           "there is an idiom in English \"be green with envy\"."),
    source("w1s4", "Lecture1.pdf", 21, "Bag-of-words approach treats all words independently of each "
           "other: student is orthogonal to pupil. Embedding: represent words with low-dimensional "
           "vectors. A word's meaning is given by the words that frequently appear close-by."),
    source("w1s5", "Lecture1.pdf", 27, "RNN pros: can process lengthy input, weights are shared across "
           "timesteps. Cons: training with BPTT has the issue of vanishing/exploding gradient; "
           "recurrent computation is slow because ht depends on ht-1, so we cannot parallelize."),
]
WEEK1 = [
    q("Language models", "What does a language model do with a piece of text?",
      ["Translates it into a fixed vector of word counts", "Assigns it a probability",
       "Labels each word with its part of speech", "Stores it for later lookup"], 1, {0: 1, 3: 1},
      "A language model assigns a probability to a piece of text.", "w1s1"),
    q("Markov assumption", "What does a trigram model assume about each word?",
      ["It depends on every earlier word in the sentence", "It depends on no other words",
       "It depends only on the previous two words", "It depends only on the next two words"], 2,
      {0: 2, 1: 1}, "An n-gram model assumes each word depends only on the last n-1 words.", "w1s2"),
    q("Sparsity", "Why would a bigram model give P(green | am) = 0?",
      ["That bigram never appeared in the training corpus", "The sentence is grammatically wrong",
       "The two words are too semantically different", "Bigram probabilities are always rounded down"], 0,
      {2: 3, 1: 1}, "Valid n-grams missing from the training corpus receive zero probability.", "w1s3"),
    q("Word embeddings", "What do word embeddings fix compared with bag-of-words vectors?",
      ["They remove the need for any training data", "They make the vocabulary larger",
       "They guarantee every n-gram has been seen", "Similar words can have similar vectors"], 3, {1: 2},
      "Bag-of-words makes student orthogonal to pupil; embeddings let similar words sit close together.", "w1s4"),
    q("Limits of RNNs", "Which are drawbacks of recurrent neural networks? Choose all that apply.",
      ["Vanishing or exploding gradients during training", "Weights cannot be shared across timesteps",
       "Each step depends on the last, so computation cannot be parallelised", "They cannot process long input"],
      [0, 2], {(0,): 3, (0, 1): 1}, "BPTT brings vanishing or exploding gradients, and recurrence stops parallelisation.",
      "w1s5", kind="mrq"),
]

# Week 2: Attention. Cross-attention and self-attention get swapped across questions.
WEEK2_SOURCES = [
    source("w2s1", "Lecture2.pdf", 17, "Strategy 1 (Greedy Decoding): select the most likely word in "
           "each step. Strategy 2 (Sampling): randomly sample from the distribution returned by the "
           "model. Strategy 3 (Sampling w/ Temperature): use temperature to modify the distribution."),
    source("w2s2", "Lecture2.pdf", 18, "Strategy 4 (Top-K Sampling): limit the model to choose from the "
           "k most likely words. Strategy 5 (Nucleus/Top-P Sampling): sample from a group of tokens whose "
           "cumulative probability is at least P. If p=0.8, the model picks the smallest set of tokens "
           "whose combined probability reaches 80%."),
    source("w2s3", "Lecture2.pdf", 28, "The final encoder state encodes all information about the "
           "source. For encoder, it is hard to compress the sentence. For decoder, it only sees same "
           "fixed representation of source."),
    source("w2s4", "Lecture2.pdf", 43, "Benefits of attention: bypass bottleneck, the decoder can "
           "directly look at source; vanishing gradient problem mitigation, a shortcut to faraway "
           "states; interpretability, we can see what decoder was focusing on."),
    source("w2s5", "Lecture2.pdf", 46, "Cross attention pays attention to the input x to generate y: "
           "looking from one current decoder state at all encoder states. Self attention: looking from "
           "each state at all other states in the same set. The animal didn't cross the street because "
           "it was too tired. What does \"it\" refer to?"),
    source("w2s6", "Lecture2.pdf", 47, "Query: a vector that represents what the current token wants "
           "to look for. Key: a vector attached to each token that lets other tokens judge how relevant "
           "that token is. Value: a vector that carries the information to be aggregated once relevance "
           "has been computed."),
]
WEEK2_A = [
    q("Top-P sampling", "With nucleus (top-P) sampling at p = 0.8, which tokens can the model choose from?",
      ["The 80 most likely tokens", "Any token with at least 80% probability",
       "The smallest set of tokens whose combined probability reaches 80%", "Every token, with 80% chance of the best one"], 2,
      {0: 6, 1: 2}, "Top-P picks the smallest set of tokens whose cumulative probability reaches P.", "w2s2"),
    q("Greedy decoding", "What does greedy decoding do at each step?",
      ["Selects the most likely word", "Samples from the full distribution",
       "Limits sampling to the top k words", "Raises the temperature until one word dominates"], 0,
      {1: 2, 2: 1}, "Greedy decoding selects the most likely word in each step.", "w2s1"),
    q("Seq2seq bottleneck", "What is the bottleneck in an encoder-decoder RNN without attention?",
      ["The decoder cannot produce variable-length output", "One fixed encoder state must carry all source information",
       "The encoder cannot read sentences longer than its window", "The decoder's weights are not shared across timesteps"], 1,
      {3: 3, 2: 2}, "The final encoder state encodes everything, so the decoder sees one fixed representation.", "w2s3"),
]
WEEK2_B = [
    q("Cross attention", "While translating a sentence, a decoder looks back at all the encoder's states. What is this called?",
      ["Self-attention", "Masked attention", "Multi-head pooling", "Cross-attention"], 3, {0: 13, 1: 1},
      "Looking from a decoder state at encoder states is cross-attention.", "w2s5", high=(0,)),
    q("Self attention", "In \"The animal didn't cross the street because it was too tired\", linking \"it\" to \"animal\" within the sentence uses what?",
      ["Cross-attention, because the model attends across the sentence", "Self-attention",
       "Mean-pooling of the hidden states", "The encoder's final state"], 1, {0: 12, 2: 1},
      "Looking from each token at the others in the same sequence is self-attention.", "w2s5", high=(0,)),
    q("Query, key, value", "In attention, which vector carries the information that gets aggregated once relevance is computed?",
      ["Query", "Key", "Value", "Positional embedding"], 2, {1: 8, 0: 2},
      "The value carries the information; query and key decide relevance.", "w2s6"),
    q("Benefits of attention", "Which are benefits of attention? Choose all that apply.",
      ["The decoder can look directly at the source", "It gives a shortcut to faraway states",
       "It removes the need for any training data", "We can see what the decoder focused on"], [0, 1, 3],
      {(0, 3): 4, (0, 1): 2, (0, 1, 2, 3): 1}, "Attention bypasses the bottleneck, eases vanishing gradients and aids interpretability.",
      "w2s4", kind="mrq"),
]

# Week 3: Transformers. Low turnout, and one question with no clear pull.
WEEK3_SOURCES = [
    source("w3s1", "Lecture3.pdf", 6, "Byte-pair encoding (BPE): start with a vocabulary containing only "
           "characters. Using a corpus of text, find the most common pair of adjacent characters and add "
           "subword to the vocab. Replace instances of the character pair with the new subword; repeat."),
    source("w3s2", "Lecture3.pdf", 8, "Position embeddings are added to each word embedding. Since we have "
           "no recurrence, the model is unaware of the position of a word in a sequence."),
    source("w3s3", "Lecture3.pdf", 18, "During training, each position should only attend to itself and "
           "earlier positions, not peeking at future tokens."),
    source("w3s4", "Lecture3.pdf", 19, "We mask out attention to future words by setting attention scores "
           "to negative infinity. Future positions receive zero attention probability."),
    source("w3s5", "Lecture3.pdf", 20, "Cross attention helps the decoder connect the generation to the "
           "input sentence. Q comes from the decoder. K and V come from the encoder."),
    source("w3s6", "Lecture3.pdf", 14, "\"add\": residual connections add the input to a block to its "
           "output. Goal: improve gradient flow, so it is easier to train a deep network."),
]
WEEK3 = [
    q("Byte-pair encoding", "How does byte-pair encoding build its vocabulary?",
      ["It starts from whole words and splits rare ones", "It repeatedly merges the most common adjacent pair",
       "It assigns one token to every sentence", "It keeps only the most frequent words"], 1, {0: 2, 3: 1},
      "BPE starts from characters and repeatedly merges the most common adjacent pair.", "w3s1"),
    q("Position embeddings", "Why does a Transformer need position embeddings?",
      ["To reduce the size of the vocabulary", "To replace the attention mechanism",
       "To stop the model overfitting", "Without recurrence, it has no sense of word order"], 3, {2: 2},
      "With no recurrence, the model is unaware of a word's position.", "w3s2"),
    q("Masked self-attention", "Why are future positions set to negative infinity before the softmax?",
      ["It speeds up training on long sequences", "It stops the encoder seeing the source sentence",
       "So they receive zero attention probability", "It makes padding tokens easier to ignore"], 2,
      {0: 3, 1: 2, 3: 2}, "Negative infinity becomes zero after the softmax, so future tokens get no attention.", "w3s4"),
    q("Cross attention inputs", "In a Transformer's cross-attention, where do Q, K and V come from?",
      ["Q from the encoder; K and V from the decoder", "Q from the decoder; K and V from the encoder",
       "All three from the decoder", "All three from the encoder"], 1, {0: 4},
      "Q comes from the decoder; K and V come from the encoder.", "w3s5"),
    q("Residual connections", "What is the main goal of residual connections?",
      ["Improve gradient flow so deep networks are easier to train", "Add more attention heads",
       "Reduce the size of the vocabulary", "Prevent the decoder seeing future tokens"], 0, {3: 1},
      "Residual connections improve gradient flow.", "w3s6"),
]

# Week 4: LLMs and prompting. One debatable question and a scaling-law mix-up. No report yet.
WEEK4_SOURCES = [
    source("w4s1", "Lecture4.pdf", 5, "Self-supervised learning: we train LLMs to do next-token prediction. "
           "We already have a huge amount of naturally occurring human-generated data."),
    source("w4s2", "Lecture4.pdf", 15, "Kaplan et al., 2020: more scale, better performance but diminishing "
           "returns. Performance improves most if model size and data size are scaled up together."),
    source("w4s3", "Lecture4.pdf", 16, "Hoffmann et al., 2022: current LLMs are undertrained. Given a fixed "
           "compute budget, a smaller model trained on much more data can outperform a larger undertrained "
           "model. We need around 20 training tokens per parameter."),
    source("w4s4", "Lecture4.pdf", 17, "Emergent abilities: an ability not acquired at small scales but "
           "suddenly possessed at larger scales, without additional fine tuning or explicitly teaching it."),
    source("w4s5", "Lecture4.pdf", 20, "Good prompts have 4 elements: instruction, context, input and "
           "output. Hallucination: we can ask the LLM to only generate a response if it knows the answer; "
           "otherwise, it can respond with \"I don't know.\""),
    source("w4s6", "Lecture4.pdf", 23, "Few-shot prompting: providing examples that can clarify expectations. "
           "Effective for nuanced tasks or when the desired output format needs to be demonstrated."),
    source("w4s7", "Lecture4.pdf", 25, "Having the model think before answering via CoT can significantly "
           "improve the model's accuracy in reasoning tasks."),
    source("w4s8", "Lecture4.pdf", 26, "Self-consistency: generating multiple responses to the same question "
           "and comparing them. Useful where accuracy and reliability are critical, such as financial "
           "analyses and legal information retrieval."),
]
WEEK4_A = [
    q("Self-supervised learning", "Why does pre-training an LLM not need human-annotated labels?",
      ["The model is told the rules of grammar first", "Reinforcement rewards replace the labels",
       "The next token in existing text is the label", "Annotators only label a small sample"], 2, {1: 3, 3: 1},
      "Next-token prediction takes its labels from naturally occurring text.", "w4s1"),
    q("Chinchilla scaling", "What did Hoffmann et al. argue about a fixed compute budget?",
      ["The largest model you can afford will always win", "Model size no longer matters at all",
       "Training data matters less than depth", "A smaller model on much more data can beat a larger undertrained one"], 3,
      {0: 9, 2: 2}, "Chinchilla argues current LLMs are undertrained: more data beats more parameters.", "w4s3", high=(0,)),
    q("Kaplan scaling", "According to Kaplan et al., what happens if you scale model size but keep data fixed?",
      ["Diminishing returns", "Performance keeps rising at the same rate",
       "Performance immediately falls", "The model develops emergent abilities"], 0, {1: 7, 3: 1},
      "Scaling one while keeping the other fixed gives diminishing returns.", "w4s2"),
    q("Emergent abilities", "What is an emergent ability?",
      ["One added through fine-tuning", "One that appears at larger scale without being taught",
       "One copied from the training data", "One only available in open-weight models"], 1, {0: 3},
      "Emergent abilities appear at larger scales without extra tuning or teaching.", "w4s4"),
]
WEEK4_B = [
    q("Prompting for reliability", "Which technique is best when accuracy matters most, such as checking legal information?",
      ["Zero-shot prompting", "Chain-of-thought prompting", "Self-consistency", "System prompts"], 2,
      {1: 13, 0: 1}, "The slides give self-consistency for cases where accuracy and reliability are critical.", "w4s8", high=(1,)),
    q("Few-shot prompting", "When is few-shot prompting most useful?",
      ["When the output format needs to be demonstrated", "When the task needs no context at all",
       "When you want to reduce the model's temperature", "When the model has no pre-trained knowledge"], 0, {1: 2, 3: 1},
      "Examples clarify expectations and demonstrate the output format.", "w4s6"),
    q("Reducing hallucination", "Which prompt instruction does the lecture suggest to reduce hallucination?",
      ["Answer in as much detail as you can", "Only answer if you know; otherwise say you don't know",
       "Put the instruction in the middle of the prompt", "Always give at least three possible answers"], 1, {0: 2},
      "We can ask the LLM to answer only if it knows, otherwise to say it doesn't.", "w4s5"),
    q("Prompt elements", "Which are among the four elements of a good prompt? Choose all that apply.",
      ["Instruction", "Temperature", "Context", "Output format"], [0, 2, 3], {(0, 1, 2): 6, (0, 2): 3},
      "The elements are instruction, context, input and output. Temperature is a parameter.", "w4s5", kind="mrq"),
]

# Week 5: RAG. Sparse and dense retrieval get swapped. No report yet.
WEEK5_SOURCES = [
    source("w5s1", "Lecture5.pdf", 9, "Chunking divides a large document into smaller segments. With chunking "
           "we improve answer precision, speed up retrieval and reduce token cost."),
    source("w5s2", "Lecture5.pdf", 10, "We usually allow chunks to overlap with their neighbors, to make sure "
           "that contextual information is not lost at chunk boundaries."),
    source("w5s3", "Lecture5.pdf", 14, "Hierarchical chunking: the pipeline matches queries against the child "
           "chunks for high precision, then retrieves the parent chunk to give extended context."),
    source("w5s4", "Lecture5.pdf", 20, "Sparse retrieval primarily captures lexical matching rather than "
           "semantic similarity. Dense retrieval is able to capture semantic similarity."),
    source("w5s5", "Lecture5.pdf", 26, "K-Nearest Neighbors results are precise, but computationally heavy and "
           "slow. Approximate nearest neighbor searches only promising parts of the vector space: faster, but "
           "may be slightly less precise."),
    source("w5s6", "Lecture5.pdf", 28, "A common design pattern: a cheap but less precise retriever fetches a "
           "small set of candidates, and a more precise but more expensive re-ranker refines the results."),
    source("w5s7", "Lecture5.pdf", 29, "Retrieval metrics: Precision is the percentage of retrieved documents "
           "that are relevant. Recall is the percentage of all relevant documents the system found. "
           "Faithfulness: whether the generated answer accurately reflects the retrieved documents."),
]
WEEK5_A = [
    q("Chunk overlap", "Why do chunks usually overlap with their neighbours?",
      ["To make the vector database smaller", "To reduce the number of embeddings needed",
       "So context isn't lost at chunk boundaries", "So each chunk can be retrieved twice"], 2, {3: 3, 0: 1},
      "Overlap keeps contextual information at chunk boundaries.", "w5s2"),
    q("Hierarchical chunking", "In hierarchical chunking, what does the system match and what does it return?",
      ["Matches the child chunk, returns its parent", "Matches the parent chunk, returns its children",
       "Matches and returns the whole document", "Matches headings, returns only headings"], 0, {1: 6, 2: 1},
      "It matches child chunks for precision, then returns the parent for context.", "w5s3"),
    q("Sparse retrieval", "A user searches for the exact term \"CRISPR-Cas9\". Which retriever is best at the exact match?",
      ["Dense retrieval, because embeddings are more accurate", "A re-ranker on its own",
       "An approximate nearest neighbour index", "Sparse retrieval"], 3, {0: 11, 2: 1},
      "Sparse retrieval captures exact lexical matches.", "w5s4", high=(0,)),
    q("Dense retrieval", "A user asks about \"staff leaving the company\" and the document says \"employee attrition\". Which retriever should find it?",
      ["Sparse retrieval, because it counts the query terms", "Dense retrieval",
       "BM25, because it normalises document length", "TF-IDF, because the terms are rare"], 1, {0: 7, 2: 2},
      "Dense retrieval captures semantic similarity without shared words.", "w5s4"),
]
WEEK5_B = [
    q("KNN and ANN", "What do you trade away by using approximate nearest neighbour instead of exact KNN?",
      ["Some precision, in return for speed", "Speed, in return for precision",
       "The ability to use embeddings", "The ability to store metadata"], 0, {1: 5, 3: 1},
      "ANN is faster but may be slightly less precise.", "w5s5"),
    q("Re-ranking", "In the common retrieval design, how are the retriever and re-ranker arranged?",
      ["An expensive re-ranker first, then a cheap retriever", "Both run on the full collection, then results are averaged",
       "A cheap retriever fetches candidates, then a precise re-ranker refines them", "The re-ranker replaces the retriever"], 2,
      {0: 6, 1: 2}, "A cheap retriever narrows the set before the expensive re-ranker refines it.", "w5s6"),
    q("Retrieval metrics", "A system retrieves 10 documents, 8 are relevant, and 20 relevant documents exist. What is its recall?",
      ["80%", "40%", "50%", "20%"], 1, {0: 9, 2: 1},
      "Recall is relevant retrieved over all relevant: 8 of 20, or 40%. 80% is precision.", "w5s7", high=(0,)),
    q("Faithfulness", "What does faithfulness measure in RAG?",
      ["Whether the answer accurately reflects the retrieved documents", "How fast the answer is produced",
       "Whether the correct document ranks first", "How much the answer matches a reference summary"], 0, {2: 3},
      "Faithfulness checks that the answer reflects what was retrieved.", "w5s7"),
]

# Week 6: Supervised fine-tuning. Still open.
WEEK6_SOURCES = [
    source("w6s1", "Lecture6.pdf", 4, "SFT: learn to generate the desired response for a given input, using "
           "input-output pairs. RLHF: make the model prefer better responses over worse ones, using preference "
           "data: for the same prompt, a preferred response and a rejected response."),
    source("w6s2", "Lecture6.pdf", 13, "Full fine-tuning updates all model parameters. Another risk: "
           "catastrophic forgetting, where the model's ability to generalize degrades as it becomes narrowly "
           "focused on its fine-tuned domain."),
    source("w6s3", "Lecture6.pdf", 16, "Adapters insert small neural network modules between transformer "
           "layers. Downside: adapters increase the inference latency of the fine-tuned model."),
    source("w6s4", "Lecture6.pdf", 19, "LoRA matches or exceeds the fine-tuning baseline. Another advantage: "
           "no additional inference latency as the low-rank update can be merged into the base weights."),
]
WEEK6 = [
    q("SFT and RLHF", "Your dataset has, for each prompt, one preferred and one rejected response. Which approach does it suit?",
      ["Supervised fine-tuning", "RLHF", "Pre-training", "Retrieval-augmented generation"], 1, {0: 4, 2: 1},
      "Preference data is what RLHF uses.", "w6s1"),
    q("Catastrophic forgetting", "What is catastrophic forgetting in fine-tuning?",
      ["The model loses its ability to generalise as it narrows to one domain", "The training data is deleted after tuning",
       "The model stops following instructions at high temperature", "Adapters overwrite the tokenizer"], 0, {1: 1},
      "The model's general ability degrades as it focuses on the tuned domain.", "w6s2"),
    q("Adapters and LoRA", "Which method can be merged into the base weights so it adds no inference latency?",
      ["Adapters", "Full fine-tuning with extra layers", "Quantisation only", "LoRA"], 3, {0: 5},
      "LoRA's low-rank update can be merged into the base weights; adapters add latency.", "w6s4"),
    q("PEFT", "What does parameter-efficient fine-tuning update?",
      ["All of the model's parameters", "A small subset of parameters",
       "Only the tokenizer", "Only the training data"], 1, {0: 2},
      "PEFT updates a small subset and keeps core weights frozen.", "w6s3"),
]

# (week, difficulty, status, questions, sources, how many respond, notes)
# A note is (question index, selection, text); it goes to a student who made that selection.
CHECKPOINTS = [
    (1, "easy", "closed", WEEK1, WEEK1_SOURCES, 28, [
        (2, 2, "Thought it was about meaning, but I may have rushed this one"),
        (4, (0,), "Wasn't sure if parallelisation counted as a drawback"),
    ]),
    (2, "easy", "closed", WEEK2_A, WEEK2_SOURCES, 27, [
        (0, 0, "Top-K and top-P blur together for me"),
        (2, 3, "Went through the slides quickly"),
    ]),
    (2, "medium", "closed", WEEK2_B, WEEK2_SOURCES, 26, [
        (0, 0, "It is attending to its own sentence pair so I went with self"),
        (1, 0, "Cross attention sounded right since it goes across the sentence"),
        (1, 0, "I thought self attention was only inside the decoder"),
        (2, 1, "Mixed up what K and V each do"),
    ]),
    (3, "hard", "closed", WEEK3, WEEK3_SOURCES, 12, [
        (2, 0, "Honestly guessed this one"),
        (3, 0, "Thought the encoder asks the question"),
    ]),
    (4, "medium", "closed", WEEK4_A, WEEK4_SOURCES, 24, [
        (1, 0, "Bigger is better was my takeaway from the scaling law"),
        (2, 1, "Assumed the trend just continues"),
    ]),
    (4, "medium", "closed", WEEK4_B, WEEK4_SOURCES, 23, [
        (0, 1, "CoT was the one the slides said improves accuracy"),
        (3, (0, 1, 2), "Temperature is something you control so I counted it"),
    ]),
    (5, "medium", "closed", WEEK5_A, WEEK5_SOURCES, 25, [
        (2, 0, "Embeddings seem like the better tech in general"),
        (1, 1, "Not sure which way round this goes"),
    ]),
    (5, "hard", "closed", WEEK5_B, WEEK5_SOURCES, 24, [
        (2, 0, "8 out of 10 seemed like the obvious calculation"),
        (1, 0, "Thought you'd want the best ranking first"),
    ]),
    (6, "medium", "published", WEEK6, WEEK6_SOURCES, 15, [
        (2, 0, "Adapters are small so I assumed they were fastest"),
    ]),
]


# Hand-written misconceptions for Weeks 1 to 3, so the cheat sheet can be seen without spending
# credits. By week and concept: option position -> (statement, reasoning, review status).
MISCONCEPTIONS = {
    (1, "Language models"): {
        0: ("Believes that a language model's output is a vector of word counts, because bag-of-words "
            "vectors are taught alongside language models.",
            "They remember the counting from bag-of-words and take that to be the model's output.",
            "proposed"),
    },
    (1, "Sparsity"): {
        2: ("Believes that a zero probability measures how different two words are in meaning, rather "
            "than whether the pair was seen in training.",
            "\"Green\" and \"am\" feel unrelated, so the zero looks like a judgement about meaning.",
            "proposed"),
    },
    (2, "Top-P sampling"): {
        0: ("Believes that the number in top-P is a count of tokens, as it is in top-K.",
            "Top-K's k is a count, so they read p = 0.8 as the 80 most likely tokens.", "proposed"),
        1: ("Believes that top-P filters each token by its own probability, rather than by the "
            "probabilities added together.",
            "They apply the 80% to one token at a time, which makes it a minimum for each token.",
            "proposed"),
    },
    (2, "Seq2seq bottleneck"): {
        3: ("Believes that the bottleneck in an RNN comes from how its weights are shared.",
            "Weight sharing is the other RNN fact they remember, so they attach the problem to it.",
            "rejected"),
    },
    (2, "Cross attention"): {
        0: ("Believes that attention is self-attention whenever the model looks back at its own "
            "earlier work, even when that work belongs to the encoder.",
            "The encoder and decoder feel like one model, so looking back seems like looking at itself.",
            "proposed"),
    },
    (2, "Self attention"): {
        0: ("Believes that cross-attention means attending across the words of one sentence.",
            "\"Cross\" reads as moving across the sentence, instead of across two sequences.",
            "proposed"),
    },
    (2, "Query, key, value"): {
        1: ("Believes that the key holds the information being retrieved, as a key leads to stored "
            "content in everyday use.",
            "Looking something up by key suggests that the key is what you end up with.", "proposed"),
    },
    (2, "Benefits of attention"): {
        1: ("Believes that a shortcut to faraway states is a benefit of residual connections only, "
            "so it can't also be a benefit of attention.",
            "They file shortcuts under residual connections and leave this option out.", "proposed"),
    },
    (3, "Masked self-attention"): {
        0: ("Believes that masking future positions is a way to speed up training rather than a way "
            "to stop the model seeing later tokens.",
            "Removing work from a calculation sounds like an optimisation.", "proposed"),
    },
    (3, "Cross attention inputs"): {
        0: ("Believes that the encoder asks the question in cross-attention because it runs first.",
            "They treat Q as coming from whichever part of the model ran earlier, which is the encoder.",
            "proposed"),
    },
}


# Why each wrong option is wrong, for the questions above. By week and concept: option position -> text.
WHY_WRONG = {
    (1, "Language models"): {
        0: "A language model gives a piece of text a probability. Word-count vectors are a separate idea.",
        2: "Labelling parts of speech is a different task from scoring how likely a text is.",
        3: "A language model scores text. It doesn't store text to look up later.",
    },
    (1, "Sparsity"): {
        1: "The model only counts what it saw, so it doesn't judge grammar.",
        2: "The zero comes from the pair not being counted, not from how different the meanings are.",
        3: "Unseen pairs get a count of zero. Rounding has nothing to do with it.",
    },
    (2, "Top-P sampling"): {
        0: "0.8 is a share of the total probability, not a number of tokens.",
        1: "The 80% applies to the tokens' probabilities added together, not to each token alone.",
        3: "Sampling is limited to the smallest set reaching 80%, not every token.",
    },
    (2, "Seq2seq bottleneck"): {
        0: "Encoder-decoder RNNs can produce output of varying length. The limit is the single state.",
        2: "An RNN has no fixed window, as it reads one token at a time.",
        3: "RNN weights are shared across timesteps, and that isn't the bottleneck.",
    },
    (2, "Cross attention"): {
        0: "Self-attention looks within one sequence, but this looks from the decoder to the encoder.",
        1: "Masking hides future positions and says nothing about looking at the encoder.",
        2: "Pooling averages states into one, whereas this weighs each encoder state.",
    },
    (2, "Self attention"): {
        0: "Cross-attention links two different sequences, and here both words are in one sentence.",
        2: "Mean-pooling treats every state alike, so it can't link \"it\" to \"animal\".",
        3: "One final state can't show which earlier word \"it\" refers to.",
    },
    (2, "Query, key, value"): {
        0: "The query is compared with the keys to decide relevance. It isn't what gets aggregated.",
        1: "The key is only used to work out relevance. The value holds the information.",
        3: "Positional embeddings record word order and aren't aggregated by relevance.",
    },
    (2, "Benefits of attention"): {
        2: "Attention still has to be trained, so it doesn't remove the need for data.",
    },
    (3, "Masked self-attention"): {
        0: "The mask stops the model seeing later tokens. Saving time isn't its purpose.",
        1: "This mask works in the decoder's self-attention and has nothing to do with the encoder.",
        3: "Padding has its own mask. Here the concern is future positions.",
    },
    (3, "Cross attention inputs"): {
        0: "This reverses them: the decoder asks with Q, and the encoder supplies K and V.",
        2: "K and V come from the encoder, as that's what the decoder is looking at.",
        3: "Q comes from the decoder. If all three came from the encoder, it would be self-attention.",
    },
}


def add_analysis(store: Store, set_id: str, week: int, questions: list[dict]) -> None:
    """Weeks with hand-written ideas get one row per option, none of them checked against slides."""
    if not any(key[0] == week for key in MISCONCEPTIONS):
        return
    for question in questions:
        correct = question["correct"] if isinstance(question["correct"], list) else [question["correct"]]
        written = MISCONCEPTIONS.get((week, question["concept"]), {})
        why_wrong = WHY_WRONG.get((week, question["concept"]), {})
        for index in range(4):
            statement, reasoning, status = written.get(index, (None, None, "proposed"))
            store.connection.execute(
                """INSERT INTO option_analysis
                   (question_set_id, question_id, option_index, is_correct, statement, reasoning,
                    why_wrong, applies_when, proposed_statement, proposed_reasoning, model,
                    slide_verdict, review_status)
                   VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'hand-written sample',
                           'not_checked', %s)""",
                (set_id, question["id"], index, index in correct, statement, reasoning,
                 why_wrong.get(index), "left_out" if index in correct else "selected", statement,
                 reasoning, status),
            )


def selected(selection):
    return sorted(selection) if isinstance(selection, tuple) else [selection]


def build_answers(rng, questions, respondents, abilities, notes):
    """Stronger students are more likely to be right, so each student's results hang together."""
    answers = {student: [] for student in respondents}
    choices = []
    for question in questions:
        correct = question["correct"] if isinstance(question["correct"], list) else [question["correct"]]
        wrong_total = sum(question["tally"].values())
        ranked = sorted(respondents, key=lambda s: abilities[s] + rng.gauss(0, 0.18), reverse=True)
        keep = len(ranked) - wrong_total
        assert keep >= 0, question["prompt"]
        wrong = [selection for selection, count in question["tally"].items() for _ in range(count)]
        rng.shuffle(wrong)
        picks = {student: None for student in ranked[:keep]}
        picks.update(zip(ranked[keep:], wrong, strict=True))
        choices.append(picks)
        for student in respondents:
            pick = picks[student]
            if pick is None:
                confidence = rng.choices(("high", "medium", "low"), (0.45, 0.45, 0.10))[0]
                chosen = correct
            else:
                weights = (0.75, 0.2, 0.05) if pick in question["high"] else (0.1, 0.4, 0.5)
                confidence = rng.choices(("high", "medium", "low"), weights)[0]
                chosen = selected(pick)
            answers[student].append({
                "question_id": question["id"], "selected_indices": chosen, "confidence": confidence,
                "clarification": "", "is_correct": set(chosen) == set(correct),
            })
    for index, selection, text in notes:
        for student in respondents:
            answer = answers[student][index]
            if choices[index][student] == selection and not answer["clarification"]:
                answer["clarification"] = text
                break
        else:
            raise ValueError(f"No student chose {selection} for: {text}")
    return answers


def remove(store: Store) -> None:
    # The description marks the sample course, so a real IS4401 course is never deleted.
    store.connection.execute(
        "DELETE FROM courses WHERE code = %s AND description = %s", (COURSE_CODE, DESCRIPTION)
    )
    store.connection.execute(
        "DELETE FROM students WHERE email LIKE %s", (f"%@{STUDENT_DOMAIN}",)
    )


def load(store: Store) -> str:
    rng = random.Random(4401)
    instructor = store.connection.execute(
        "SELECT id FROM instructors WHERE LOWER(email) = %s", (INSTRUCTOR_EMAIL,)
    ).fetchone()
    if not instructor:
        instructor = store.connection.execute(
            "INSERT INTO instructors (id, name, email, password_hash) "
            "VALUES (%s, 'Default instructor', %s, %s) RETURNING id",
            (uuid4().hex, INSTRUCTOR_EMAIL, auth.hash_password("educatalyst")),
        ).fetchone()
    # A course's code and term must be unique, so sit beside a real IS4401 course if there is one.
    term = COURSE_TERM
    if store.connection.execute(
        "SELECT 1 FROM courses WHERE code = %s AND term = %s", (COURSE_CODE, term)
    ).fetchone():
        term = f"{COURSE_TERM} (sample)"
    course = uuid4().hex
    store.connection.execute(
        "INSERT INTO courses (id, code, name, term, description, color, enrolment_token) "
        "VALUES (%s, %s, %s, %s, %s, 'blue', %s)",
        (course, COURSE_CODE, COURSE_NAME, term, DESCRIPTION, uuid4().hex),
    )
    store.connection.execute(
        "INSERT INTO course_instructors (course_id, instructor_id) VALUES (%s, %s)",
        (course, instructor["id"]),
    )
    password = auth.hash_password(STUDENT_PASSWORD)
    students, abilities = [], {}
    for name in NAMES:
        # Fixed ids keep note order the same on every load, so saved reports cite the right notes.
        student = uuid5(NAMESPACE_URL, f"educatalyst-seed/student/{name}").hex
        students.append(student)
        abilities[student] = rng.betavariate(5, 2)
        email = f"{name.lower().replace(' ', '.')}@{STUDENT_DOMAIN}"
        matric = f"A0{rng.randrange(200000, 299999)}{rng.choice('ABEHJLMNRUWXY')}"
        store.connection.execute(
            "INSERT INTO students (id, student_id, name, email, password_hash) "
            "VALUES (%s, %s, %s, %s, %s)",
            (student, matric, name, email, password),
        )
        store.connection.execute(
            "INSERT INTO student_enrolments (student_id, course_id) VALUES (%s, %s)",
            (student, course),
        )
    now = datetime.now(UTC)
    for position, (week, difficulty, status, questions, sources, turnout, notes) in enumerate(CHECKPOINTS):
        items = []
        for question in questions:
            question["id"] = uuid5(NAMESPACE_URL, f"educatalyst-seed/{week}/{question['concept']}").hex
            items.append({
                "id": question["id"], "concept": question["concept"], "type": question["kind"],
                "prompt": question["prompt"], "options": question["options"],
                "correct_indices": question["correct"] if isinstance(question["correct"], list) else [question["correct"]],
                "explanation": question["explanation"], "source_ids": [question["source"]],
            })
        # Keeps the same students turning up from week to week, weaker ones a little less often.
        respondents = sorted(students, key=lambda s: abilities[s] + rng.gauss(0, 0.35), reverse=True)[:turnout]
        answers = build_answers(rng, questions, respondents, abilities, notes)
        created = now - timedelta(weeks=6 - week) + timedelta(hours=position)
        set_id = uuid5(NAMESPACE_URL, f"educatalyst-seed/set/{week}/{difficulty}/{position}").hex
        store.connection.execute(
            """INSERT INTO question_sets (id, course_id, week, difficulty, format, status, model,
                   questions, sources, source_count, share_token, created_at)
               VALUES (%s, %s, %s, %s, 'mixed', %s, 'hand-written sample', %s, %s, %s, %s, %s)""",
            (set_id, course, week, difficulty, status, Jsonb(items), Jsonb(sources), len(sources),
             uuid4().hex, created),
        )
        add_analysis(store, set_id, week, questions)
        for student in respondents:
            store.connection.execute(
                "INSERT INTO question_responses (id, question_set_id, student_id, answers, created_at) "
                "VALUES (%s, %s, %s, %s, %s)",
                (uuid4().hex, set_id, student, Jsonb(answers[student]),
                 min(created + timedelta(hours=rng.randrange(2, 90)), now)),
            )
    return course


def save_report(store: Store, course: str, week: int, report: dict, model: str) -> None:
    numbers, _ = class_insights.build_numbers(store, course, week)
    parsed = Report(**report)
    class_insights._check_report(parsed, numbers)
    store.connection.execute(
        "INSERT INTO class_insights (course_id, week, model, status, numbers, report, completed_at) "
        "VALUES (%s, %s, %s, 'completed', %s, %s, CURRENT_TIMESTAMP)",
        (course, week, model, Jsonb(numbers), Jsonb(parsed.model_dump())),
    )


def generate_reports(store: Store, course: str) -> dict:
    """Runs the real writer and reviewer once per week. Never run this against a live backend."""
    class_insights.MAX_ATTEMPTS = 1
    model = os.environ["OPENAI_INSIGHT_MODEL"]
    saved = {}
    for week in REPORT_WEEKS:
        numbers, excerpts = class_insights.build_numbers(store, course, week)
        data = class_insights._for_ai(numbers, excerpts)
        draft = class_insights._write(model, data, numbers)
        review, report = class_insights._review(model, data, numbers, draft)
        saved[str(week)] = {"model": model, "report": report.model_dump()}
        print(f"Week {week}: {len(draft.cards)} drafted, {len(report.cards)} kept.")
        print(json.dumps({"draft": draft.model_dump(), "review": review.model_dump()}))
    REPORTS_FILE.write_text(json.dumps(saved, indent=1))
    return saved


def main() -> None:
    store = Store()
    try:
        if "--generate-reports" in sys.argv:
            live = store.connection.execute(
                "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() "
                "AND pid <> pg_backend_pid() AND state IS NOT NULL LIMIT 1"
            ).fetchone()
            if live:
                raise SystemExit("Another connection is using this database. Use an empty one, "
                                 "then load the saved reports with no flag.")
        with store.connection.transaction():
            remove(store)
            if "--remove" in sys.argv:
                print("Removed the IS4401 sample course and its sample students.")
                return
            course = load(store)
            saved = (generate_reports(store, course) if "--generate-reports" in sys.argv
                     else json.loads(REPORTS_FILE.read_text()) if REPORTS_FILE.exists() else {})
            for week, entry in saved.items():
                save_report(store, course, int(week), entry["report"], entry["model"])
            print(f"Added the {COURSE_CODE} sample course. Weeks with a report: "
                  f"{sorted(int(week) for week in saved)}.")
            print(f"Log in as {INSTRUCTOR_EMAIL} with the password educatalyst.")
            rows = store.connection.execute(
                """SELECT status, numbers, report FROM class_insights WHERE course_id = %s ORDER BY week""",
                (course,),
            ).fetchall()
            numbers = rows[0]["numbers"] if rows else class_insights.build_numbers(store, course, 1)[0]
            print("Weeks (week, % correct, responded, of):", [
                (w["week"], w["percent_correct"], w["responded_count"], w["enrolled_count"])
                for w in numbers["history"]
            ])
    finally:
        store.close()


if __name__ == "__main__":
    main()
