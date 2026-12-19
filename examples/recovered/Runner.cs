using System;
using System.Diagnostics;
using System.Collections.Generic;
using System.Globalization;

class Runner {
    static long Sum(long[] values, int rounds) {
        long sum = 0;
        for (int r = 0; r < rounds; r++)
            for (int i = 0; i < values.Length; i++) sum += Rule.Charge(values[i]);
        return sum;
    }
    static void Main(string[] args) {
        var inputs = new List<long>();
        string line;
        while ((line = Console.ReadLine()) != null) inputs.Add(long.Parse(line, CultureInfo.InvariantCulture));
        var values = inputs.ToArray();
        if (args.Length == 0) {
            foreach (long x in values) Console.WriteLine(Rule.Charge(x).ToString(CultureInfo.InvariantCulture));
            return;
        }
        int rounds = int.Parse(args[0]);
        Console.WriteLine(Sum(values, 100));
        var clock = Stopwatch.StartNew();
        long total = Sum(values, rounds);
        clock.Stop();
        Console.WriteLine(total);
        Console.WriteLine((long)(clock.ElapsedTicks * 1e9 / Stopwatch.Frequency));
    }
}
