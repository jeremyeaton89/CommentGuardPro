let elements = [];
document
  .querySelectorAll(".ytd-comment-thread-renderer yt-attributed-string span")
  .forEach((element) => {
    let text = element.innerText;
    if (text) {
      elements.push(element.innerText);
    }
  });

console.log(elements);
