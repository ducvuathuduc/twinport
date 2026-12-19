public static class Recovered {
    public static long Charge(long units) {
        if (units < 0) return -1;
        if (units <= 1000) return 0;
        return ((units - 1000 + 249) / 250) * 35;
    }
}
