# List of thigns to address

## Discover Page
1. [x] Rotten Tomato and IMDB scores are missing from the film tiles. Add these as well as TMDB where available.
1. [x] When I press Back to Discover the previous search is lost, make it so the list is remembered without having to re-do the search.
1. [x] The film posters are still not being shown on either the "Discover" or the "Detail" page
1. [x] Place holder film artwork too large, reduce by approximately one third in height
1. [x] the artwork still isn't pulling images from Wikidata (previously mistakenly identified as DBpedia), this should be default/preference 
1. [x] Sort & result limit should also allow sorting 
by Rotten Tomatoes and or IMDb score
1. [x] Some film names still appearing as IDs
    - e.g. Q142309365  
1. [x] Add language filter with default to be English
1. [ ] Allow results to be toggled between grid of artwork to more of a tabulated list with mini icons/artwork 
1. [x] Improve the display ratio of the film artwork, currently the square format is cropping too much of the image

## General 
1. [x] Add necessary notices / warnings etc associated with using the TMDB licence, to both the UI and any relevant documentation.
1. [x] Getting `HTTP 500/timeout` when searching for key actor `Toby Jones`, Language `English`, sort by Rotten Tomatoes Top 10 Descending, Release Year `2010-2027` and Rotten Tomato score > 79%
1. [x] Can we register users using the social/google/outlook account and store their lists and preferences remotely
1. [ ] Optimise the order on the SPARQL queries.
1. [x] Investigate the benefit of adding a dedicated DBpedia service (e.g. for richer artwork or metadata not present in Wikidata)
1. [ ] Option for user to request API keys are not stored in Firebase.
1. [ ] Encrypt API keys with user credentials before saving to Firestore.
1. [ ] Deploy the app to Firebase Hosting.

## Bug List
1. [x] When a user logs out of the application, their credentials like TMDB API Key are retained - they should be removed from any local cache.
1. [x] When a user logs out of the application, their "My List" is retained - it should be removed from any local cache.
1. [x] When I logout and log back in, "My List" and API keys and user settings have all gone. They should be retained between logging out and in.
1. [ ] It seems if the film poster is not retireved when going to view My List the placeholder image is there. This occurs even after confirming a valid TMBD API key and other posters showing when searching. If a poster is not cached, the app should try to retrieve it when displaying "My List"
