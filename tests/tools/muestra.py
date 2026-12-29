"""La colección de las capturas del README: series conocidas, con los tomos inventados.   python -m tests.tools.muestra URL"""
import sys

from .fake_covers import fill

SERIES = [("Akira", "Katsuhiro Otomo", "1-6", ""), ("Blue Period", "Tsubasa Yamaguchi", "1-9", "10"), ("Chainsaw Man", "Tatsuki Fujimoto", "1-11", ""),
          ("Dungeon Meshi", "Ryoko Kui", "1-5, 7", "6"), ("Frieren", "Kanehito Yamada y Tsukasa Abe", "1-6, 8", ""), ("Nana", "Ai Yazawa", "1-12", ""),
          ("Slam Dunk", "Takehiko Inoue", "1-8", ""), ("Spy x Family", "Tatsuya Endo", "1-7", "8-9"), ("Vinland Saga", "Makoto Yukimura", "1-10", ""),
          ("Witch Hat Atelier", "Kamome Shirahama", "1-8", ""), ("Yotsuba", "Kiyohiko Azuma", "1-4", "5")]

if __name__ == "__main__":
    fill(sys.argv[1], SERIES)
